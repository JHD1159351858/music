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
# 安装目标统一为 .python-packages（配合 PYTHONPATH 使用），解释器按系统 python3 → 自包含 python → venv 顺序。
# 历史坑：invoking `python3 -m venv` 在缺 ensurepip 的镜像上必然失败（曾把 venv 当作兜底主路径），
# 且 pip --target 不带 --upgrade 时会跳过已存在的残缺包目录导致依赖永远修不好——两者都已修正。
PBS_VERSION=20240415
PBS_FILE="cpython-3.12.3%2B${PBS_VERSION}-x86_64-unknown-linux-gnu-install_only.tar.gz"
PBS_URLS=(
  "https://gh-proxy.com/https://github.com/astral-sh/python-build-standalone/releases/download/${PBS_VERSION}/${PBS_FILE}"
  "https://ghproxy.net/https://github.com/astral-sh/python-build-standalone/releases/download/${PBS_VERSION}/${PBS_FILE}"
  "https://github.com/astral-sh/python-build-standalone/releases/download/${PBS_VERSION}/${PBS_FILE}"
)
PIP_MIRRORS=("https://mirrors.cloud.tencent.com/pypi/simple/" "https://mirrors.aliyun.com/pypi/simple/" "https://pypi.tuna.tsinghua.edu.cn/simple")
M21_START=$(date +%s)
echo "[music21] M21_START $(date -d "@${M21_START}" '+%F %T')"
(
  set +e
  REQUIRE=scripts/music21/requirements.txt
  probe() { "$1" -c 'import music21, defusedxml; from music21 import converter' >/dev/null 2>&1; }
  probe_pkgs() { PYTHONPATH=.python-packages "$1" -c 'import music21, defusedxml; from music21 import converter' >/dev/null 2>&1; }
  echo "[music21] checking existing parser..."
  # 复用顺序与运行时 resolveMusic21Python 一致：venv 自带依赖 → 系统 python3 + .python-packages → 自包含 python + .python-packages
  if [[ -x .venv-music21/bin/python ]] && probe .venv-music21/bin/python; then
    echo "[music21] OK: 复用 .venv-music21"
    exit 0
  fi
  if command -v python3 >/dev/null 2>&1 && probe_pkgs "$(command -v python3)"; then
    echo "[music21] OK: 复用系统 python3 + .python-packages"
    exit 0
  fi
  if [[ -x .python-runtime/python/bin/python3 ]] && probe_pkgs .python-runtime/python/bin/python3; then
    echo "[music21] OK: 复用自包含 python + .python-packages"
    exit 0
  fi
  echo "[music21] 未找到可用解析环境，开始 best-effort 安装..."
  # 整块 300s 硬时限：装 56 个包约 20~60s，剩余预算留给下载失败重试，但绝不能拖垮构建预算
  M21_DEADLINE=$(( SECONDS + 300 ))
  guard_m21() { (( SECONDS < M21_DEADLINE )) || { echo "[music21] WARN: 整体超过 300s 硬时限，放弃（网站构建继续）" >&2; exit 0; }; }
  # 自包含解释器（python-build-standalone install_only）**不带 pip**，但内置 ensurepip 的 whl；
  # 系统精简 python 也可能剥掉 pip。缺 pip 直接 `-m pip install` 必然失败（曾导致生产侧永远装不上），
  # 所以先用 ensurepip 自举，再退回 --user（系统 site-packages 不可写时）。
  ensure_pip() { # $1=python 可执行文件
    local PY=$1
    "$PY" -m pip --version >/dev/null 2>&1 && return 0
    echo "[music21] ${PY} 缺 pip，用 ensurepip 自举 ..."
    "$PY" -m ensurepip --upgrade >/dev/null 2>&1 \
      || "$PY" -m ensurepip --user --upgrade >/dev/null 2>&1 \
      || timeout 120 "$PY" -m ensurepip --default-pip >/dev/null 2>&1
    "$PY" -m pip --version >/dev/null 2>&1
  }
  # --upgrade 必须保留：残缺的包目录（上次安装被打断）否则会被 pip 判为“已安装”而永远修不好
  install_pip() { # $1=python 可执行文件
    local PY=$1 M PIP_OK=""
    ensure_pip "$PY" || { echo "[music21] WARN: ${PY} 无法获得 pip，跳过该方案" >&2; return 1; }
    for M in "${PIP_MIRRORS[@]}"; do
      guard_m21
      echo "[music21] pip install (${PY} via ${M}) ..."
      if timeout 180 "$PY" -m pip install --disable-pip-version-check --timeout 60 --upgrade --target .python-packages --index-url "$M" -r "$REQUIRE"; then PIP_OK=1; break; fi
      echo "[music21] WARN: 源 ${M} 失败，尝试下一源" >&2
    done
    if [[ -z "$PIP_OK" ]]; then
      guard_m21
      echo "[music21] pip install (${PY} via default index) ..."
      timeout 180 "$PY" -m pip install --disable-pip-version-check --timeout 60 --upgrade --target .python-packages -r "$REQUIRE" && PIP_OK=1
    fi
    [[ -n "$PIP_OK" ]]
  }
  # 方案 1（首选）：系统 python3 + pip --target .python-packages，不需要 venv、不需要下载解释器
  # 只要求有 python3，pip 缺失由 ensure_pip 用 ensurepip 补齐（实测 21s 装完 56 个包）
  if command -v python3 >/dev/null 2>&1; then
    echo "[music21] [1] system python3 + .python-packages"
    if install_pip "$(command -v python3)" && probe_pkgs python3; then
      echo "[music21] OK: 系统 python3 解析环境就绪"
      exit 0
    fi
    echo "[music21] WARN: [1] 系统 python3 方案失败，继续尝试自包含解释器" >&2
  else
    echo "[music21] WARN: [1] 系统 python3 或 pip 不可用，尝试自包含解释器" >&2
  fi
  # 方案 2：自包含 python（镜像无系统 python 时）
  echo "[music21] [2] self-contained python-build-standalone ..."
  # 目录存在但缺少解释器（历史残留/部分清理）时按“未安装”处理，否则会跳过下载、永远装不上
  if [[ ! -x .python-runtime/python/bin/python3 ]]; then
    [[ -d .python-runtime ]] && rm -rf .python-runtime
    DL_OK=""
    for U in "${PBS_URLS[@]}"; do
      guard_m21
      echo "[music21] downloading standalone python (${U}) ..."
      if timeout 230 curl -fsSL --retry 1 -m 220 -o /tmp/pbs.tar.gz "$U"; then DL_OK=1; break; fi
      echo "[music21] WARN: 下载失败 ${U}，尝试下一源" >&2
    done
    if [[ -n "$DL_OK" ]]; then
      mkdir -p .python-runtime
      if ! tar -xzf /tmp/pbs.tar.gz -C .python-runtime; then
        echo "[music21] WARN: [2] 解压失败，跳过" >&2
        rm -rf .python-runtime
      fi
      rm -f /tmp/pbs.tar.gz
    else
      echo "[music21] WARN: [2] 所有 standalone 下载源均失败，跳过" >&2
    fi
  fi
  if [[ -x .python-runtime/python/bin/python3 ]]; then
    SPR=.python-runtime/python/bin/python3
    echo "[music21] [2] standalone python: $($SPR --version 2>&1)"
    if install_pip "$SPR" && probe_pkgs "$SPR"; then
      echo "[music21] OK: 自包含 python 解析环境就绪"
      exit 0
    fi
    echo "[music21] WARN: [2] 自包含方案装 music21 失败" >&2
  fi
  # 方案 3：系统 python3 + venv（仅当镜像带 ensurepip；否则 -m venv 直接失败，属预期）
  echo "[music21] [3] system python3 + venv ..."
  if command -v python3 >/dev/null 2>&1 && python3 -m venv .venv-music21 >/dev/null 2>&1; then
    if install_pip .venv-music21/bin/python && probe_pkgs .venv-music21/bin/python; then
      echo "[music21] OK: venv 解析环境就绪"
      exit 0
    fi
  fi
  echo "[music21] WARN: music21 解析环境不可用（三种方案均失败），网站构建继续" >&2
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
