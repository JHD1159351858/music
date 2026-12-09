#!/bin/bash
set -Eeuo pipefail

CODER_PROJECTS_PATH="${CODER_PROJECTS_PATH:-$(pwd)}"
echo "Working directory: ${CODER_PROJECTS_PATH}"
cd "${CODER_PROJECTS_PATH}" || { echo "ERROR: 目录不存在 ${CODER_PROJECTS_PATH}" >&2; exit 1; }

# 引入统一堆探测库
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/heap.sh"

# 堆上限为单进程值（MAX_HEAP_MB 注入优先，仍被 clamp），heap.sh 已按 (1+worker数) 分摊
AVAIL_MB=$(read_mem_limit_mb)
MAX_HEAP_MB=$(compute_heap_mb build "${MAX_HEAP_MB:-}")
BUILD_ENV="NODE_OPTIONS=--max-old-space-size=${MAX_HEAP_MB}"

# RAYON/TURBO 按 CPU 配额（共享一份原生内存的线程池）；NEXT_BUILD_CPUS 是页面收集 worker 数：
# 每个 worker 是独立 V8 isolate，另需预留 CodeRange 虚拟内存，2GB 受限构建容器下多 worker
# 会 SIGTRAP（Failed to reserve virtual memory for CodeRange）中断构建。固定默认 1（外部可
# 覆盖），编译并行度由 TURBO_TASKS 原生线程承担，不受影响。
CPU_LIMIT=$(read_cpu_limit)
export RAYON_NUM_THREADS="${CPU_LIMIT}"
export TURBO_TASKS_AVAILABLE_PARALLELISM="${CPU_LIMIT}"
export NEXT_BUILD_CPUS="${NEXT_BUILD_CPUS:-1}"

echo "Build Node heap ceiling: ${MAX_HEAP_MB}MB per process x $(( NEXT_BUILD_CPUS + 1 )) procs (container available: ${AVAIL_MB}MB, cgroup-aware)"
echo "Build parallelism: workers=${NEXT_BUILD_CPUS} rayon_threads=${CPU_LIMIT} (container CPU quota)"

echo "Installing dependencies..."
DEP_INSTALL_START=${SECONDS}
pnpm install --prefer-frozen-lockfile --prefer-offline --reporter=append-only
echo "Dependencies installed in $(( SECONDS - DEP_INSTALL_START ))s"

BUILD_START=${SECONDS}
echo "Building the Next.js project..."
env ${BUILD_ENV} pnpm next build
echo "Next.js build finished in $(( SECONDS - BUILD_START ))s"

# 容错模式：music21 是可选增强能力，任何一步失败只告警、绝不让网站构建整体失败。
# 放在 next build 之后安装：构建期若项目根存在 .venv-music21，Turbopack 会追踪
# src/lib/music21-analysis.ts 引用的 .venv-music21/bin/python symlink（指向 venv 外系统 python，
# 超出沙箱 root）而 panic。next build 完成后再装，规避该问题；tsup 不扫描 .venv 内容，不受影响。
# 运行时镜像通常无系统 python：优先下载 python-build-standalone 自包含解释器到 .python-runtime/
# （pip --target 装到 .python-packages/），失败时回退到系统 python3 的 venv 方案。
PBS_VERSION=20240415
PBS_FILE="cpython-3.12.3%2B${PBS_VERSION}-x86_64-unknown-linux-gnu-install_only.tar.gz"
PBS_URLS=(
  "https://gh-proxy.com/https://github.com/astral-sh/python-build-standalone/releases/download/${PBS_VERSION}/${PBS_FILE}"
  "https://ghproxy.net/https://github.com/astral-sh/python-build-standalone/releases/download/${PBS_VERSION}/${PBS_FILE}"
  "https://github.com/astral-sh/python-build-standalone/releases/download/${PBS_VERSION}/${PBS_FILE}"
)
PIP_MIRRORS=("https://mirrors.aliyun.com/pypi/simple/" "https://pypi.tuna.tsinghua.edu.cn/simple" "https://mirrors.ivolces.com/pypi/simple/")
M21_START=$(date +%s)
echo "[music21] M21_START $(date -d "@${M21_START}" '+%F %T')"
(
  set +e
  echo "[music21] checking isolated parser..."
  # 解析环境（.python-runtime + .python-packages）作为项目文件随仓库携带时直接复用，
  # 构建/部署不再依赖联网下载安装，秒过且不受下方 120s 硬时限影响。
  if [[ -x .python-runtime/python/bin/python3 ]] && PYTHONPATH=.python-packages .python-runtime/python/bin/python3 -c 'import music21, defusedxml' >/dev/null 2>&1; then
    echo "[music21] OK: 复用项目内已携带的解析环境"
    exit 0
  fi
  echo "[music21] 项目内未携带可用解析环境，回退到在线安装（best-effort）..."
  REQUIRE=scripts/music21/requirements.txt
  # 整块 120s 硬时限：这是最佳努力增强，绝不能拖垮 20 分钟构建预算
  M21_DEADLINE=$(( SECONDS + 120 ))
  guard_m21() { (( SECONDS < M21_DEADLINE )) || { echo "[music21] WARN: 整体超过 120s 硬时限，放弃（网站构建继续）" >&2; exit 0; }; }
  install_pip() { # $1=python 可执行文件
    local PY=$1 M PIP_OK=""
    for M in "${PIP_MIRRORS[@]}"; do
      guard_m21
      echo "[music21] pip install (${PY} via ${M}) ..."
      if timeout 180 "$PY" -m pip install --disable-pip-version-check --timeout 60 --target .python-packages --index-url "$M" -r "$REQUIRE"; then PIP_OK=1; break; fi
      echo "[music21] WARN: 源 ${M} 失败，尝试下一源" >&2
    done
    if [[ -z "$PIP_OK" ]]; then
      guard_m21
      echo "[music21] pip install (${PY} via default index) ..."
      timeout 180 "$PY" -m pip install --disable-pip-version-check --timeout 60 --target .python-packages -r "$REQUIRE" && PIP_OK=1
    fi
    [[ -n "$PIP_OK" ]]
  }
  # 1) 方案A：自包含 python（运行时无需系统 python）
  echo "[music21] [A] self-contained python-build-standalone ..."
  # 目录存在但缺少解释器（历史残留/部分清理）时按“未安装”处理，否则会跳过下载、永远装不上
  if [[ ! -x .python-runtime/python/bin/python3 ]]; then
    [[ -d .python-runtime ]] && rm -rf .python-runtime
    DL_OK=""
    for U in "${PBS_URLS[@]}"; do
      guard_m21
      echo "[music21] downloading standalone python (${U}) ..."
      if timeout 240 curl -fsSL --retry 2 -m 240 -o /tmp/pbs.tar.gz "$U"; then DL_OK=1; break; fi
      echo "[music21] WARN: 下载失败 ${U}，尝试下一源" >&2
    done
    if [[ -n "$DL_OK" ]]; then
      mkdir -p .python-runtime
      if ! tar -xzf /tmp/pbs.tar.gz -C .python-runtime; then
        echo "[music21] WARN: [A] 解压失败，回退 venv 方案" >&2
        rm -rf .python-runtime
        exit 0
      fi
      rm -f /tmp/pbs.tar.gz
    else
      echo "[music21] WARN: [A] 所有 standalone 下载源均失败，回退 venv 方案" >&2
      exit 0
    fi
  fi
  if [[ -d .python-runtime/python/bin ]]; then
    SPR=.python-runtime/python/bin/python3
    echo "[music21] [A] standalone python: $($SPR --version 2>&1)"
    install_pip "$SPR"
    if SPRV="$(PYTHONPATH=.python-packages "$SPR" -c 'import music21; print(music21.__version__)' 2>/dev/null)"; then
      echo "[music21] OK: standalone music21 installed: ${SPRV}"
      exit 0
    fi
    echo "[music21] WARN: [A] 自包含方案装 music21 失败，回退 venv 方案" >&2
  fi
  # 2) 方案B：系统 python3 + venv（运行时需有该解释器）
  echo "[music21] [B] system python3 + venv ..."
  if ! command -v python3 >/dev/null 2>&1; then
    echo "[music21] WARN: python3 不可用，跳过（网站构建继续）" >&2
    exit 0
  fi
  echo "[music21] using python3: $(command -v python3)"
  guard_m21
  # 已存在的 venv 可能 site-packages 已空（目录残留），-m venv 不会补装依赖，交给下方 pip 统一安装
  if ! python3 -m venv .venv-music21; then
    echo "[music21] WARN: venv 创建失败，跳过（网站构建继续）" >&2
    exit 0
  fi
  PY=.venv-music21/bin/python
  if install_pip "$PY"; then
    if V="$(PYTHONPATH=.python-packages "$PY" -c 'import music21, defusedxml; print(music21.__version__)' 2>/dev/null)"; then
      echo "[music21] OK: venv music21 installed: ${V}"
      exit 0
    fi
  fi
  echo "[music21] WARN: music21 解析环境不可用（自包含与 venv 均失败），网站构建继续" >&2
) || {
  echo "[music21] WARN: 安装过程发生意外异常，已兜底跳过（网站构建继续）" >&2
}
M21_END=$(date +%s)
echo "[music21] M21_END $(date -d "@${M21_END}" '+%F %T') elapsed $(( M21_END - M21_START ))s"

echo "Bundling server with tsup..."
env ${BUILD_ENV} pnpm tsup src/server.ts --format cjs --platform node --target node24 --outDir dist --no-splitting --no-minify
echo "Build duration: $(( SECONDS - BUILD_START ))s"

du -sh .next dist 2>/dev/null || true

# 构建后断言：验证客户端生产 sourcemap 已关闭（仅 WARN 不中断构建）
echo "Running post-build assertions..."
if [[ -d .next/static ]]; then
  CLIENT_MAP_COUNT=$(find .next/static -name '*.map' 2>/dev/null | wc -l | tr -d ' ')
else
  CLIENT_MAP_COUNT=0
fi
if [[ "${CLIENT_MAP_COUNT}" -gt 0 ]]; then
  echo "WARN: .next/static 下发现 ${CLIENT_MAP_COUNT} 个 .map 文件，productionBrowserSourceMaps 可能未生效" >&2
else
  echo "OK: 客户端生产 sourcemap 已关闭（.next/static 无 .map）"
fi

echo "Build completed successfully!"
