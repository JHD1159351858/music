#!/bin/bash
set -Eeuo pipefail

CODER_PROJECTS_PATH="${CODER_PROJECTS_PATH:-$(pwd)}"


PORT=5000
DEPLOY_RUN_PORT="${DEPLOY_RUN_PORT:-$PORT}"


cd "${CODER_PROJECTS_PATH}" || {
    echo "ERROR: 工作目录不存在 -> ${CODER_PROJECTS_PATH}" >&2
    exit 1
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/heap.sh"

# 自证生产环境，不依赖平台注入（漏注入会退化成 dev 模式致内存暴涨）
export CODER_PROJECT_ENV=PROD
export NODE_ENV=production

AVAIL_MB=$(read_mem_limit_mb)
MAX_HEAP_MB=$(compute_heap_mb start "${MAX_HEAP_MB:-}")

# 端口合法性校验
if ! [[ "${DEPLOY_RUN_PORT}" =~ ^[0-9]+$ ]] || [[ "${DEPLOY_RUN_PORT}" -lt 1 ]] || [[ "${DEPLOY_RUN_PORT}" -gt 65535 ]]; then
    echo "ERROR: DEPLOY_RUN_PORT 端口非法，必须 1~65535" >&2
    exit 1
fi

echo "========================================"
echo "Service start config:"
echo "Workdir:    ${CODER_PROJECTS_PATH}"
echo "Listen Port:${DEPLOY_RUN_PORT}"
echo "Node Heap:  ${MAX_HEAP_MB} MB (container available: ${AVAIL_MB}MB, cgroup-aware)"
echo "Project Env:${CODER_PROJECT_ENV}"
echo "========================================"
echo "Starting HTTP service..."

# music21 解析环境自愈（best-effort）：构建期若因网络/镜像差异没装成，启动时再补一次。
# 探活链与运行时 resolveMusic21Python 一致；命中只花一次 python 启动（~1s），失败仅告警、绝不阻断服务。
m21_probe() { "$1" -c 'import music21, defusedxml; from music21 import converter' >/dev/null 2>&1; }
m21_probe_pkgs() { PYTHONPATH="${CODER_PROJECTS_PATH}/.python-packages" "$1" -c 'import music21, defusedxml; from music21 import converter' >/dev/null 2>&1; }
M21_OK=0
if [[ -x .venv-music21/bin/python ]] && m21_probe .venv-music21/bin/python; then M21_OK=1; fi
if [[ "${M21_OK}" -eq 0 ]] && command -v python3 >/dev/null 2>&1 && m21_probe_pkgs python3; then M21_OK=1; fi
if [[ "${M21_OK}" -eq 0 ]] && [[ -x .python-runtime/python/bin/python3 ]] && m21_probe_pkgs .python-runtime/python/bin/python3; then M21_OK=1; fi
if [[ "${M21_OK}" -eq 0 ]]; then
    echo "[music21] 解析环境不可用，启动前 best-effort 自愈 ..." >&2
    (
        set +e
        if command -v python3 >/dev/null 2>&1; then
            python3 -m pip --version >/dev/null 2>&1 || python3 -m ensurepip --upgrade >/dev/null 2>&1
            for M in https://mirrors.cloud.tencent.com/pypi/simple/ https://mirrors.aliyun.com/pypi/simple/ https://pypi.tuna.tsinghua.edu.cn/simple; do
                timeout 90 python3 -m pip install --disable-pip-version-check --timeout 60 --upgrade \
                    --target .python-packages --index-url "$M" -r scripts/music21/requirements.txt && break
            done
            if m21_probe_pkgs python3; then
                echo "[music21] OK: 启动期自愈成功（系统 python3 + .python-packages）"
            else
                echo "[music21] WARN: 启动期自愈未成功，乐谱分析将降级（服务照常启动）" >&2
            fi
        else
            echo "[music21] WARN: 无系统 python3，跳过启动期自愈" >&2
        fi
    ) || true
fi

PORT="${DEPLOY_RUN_PORT}" CODER_PROJECT_ENV=PROD NODE_OPTIONS="--max-old-space-size=${MAX_HEAP_MB}" exec node dist/server.js
