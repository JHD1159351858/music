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
# 安装目标统一为 .python-packages（配合 PYTHONPATH 使用），解释器只认镜像自带的系统 python3。
# 生产运行容器实测没有 python3（启动日志 `[music21] WARN: 无系统 python3`），构建期下载的
# 解释器与依赖也不会进入运行容器——所以这里不再下载 python-build-standalone，没有 python3 就直接跳过，
# 由 `/api/analysis` 的内置 JS 解析器保证琴谱分析可用（音乐史与图片识别不依赖 Python）。
# 历史坑：`python3 -m venv` 在缺 ensurepip 的镜像上必然失败；pip --target 不带 --upgrade 会跳过残缺目录；
# python-build-standalone 的 install_only 包不自带 pip——都不要再走回去。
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
  # 镜像没有 python3 时直接跳过：生产运行容器同样没有 python3，装了也带不过去，
  # 反而每此部署白等 3~4 分钟下载解释器。此时 `/api/analysis` 走内置 JS 解析器。
  if ! command -v python3 >/dev/null 2>&1; then
    echo "[music21] SKIP: 镜像无系统 python3，跳过安装（琴谱分析改用内置 JS 解析器）"
    exit 0
  fi
  # 方案 1（首选）：系统 python3 + pip --target .python-packages，不需要 venv、不需要下载解释器
  # 只要求有 python3，pip 缺失由 ensure_pip 用 ensurepip 补齐（实测 17.6s 装完 56 个包）
  echo "[music21] [1] system python3 + .python-packages"
  if install_pip "$(command -v python3)" && probe_pkgs python3; then
    echo "[music21] OK: 系统 python3 解析环境就绪"
    exit 0
  fi
  echo "[music21] WARN: [1] 系统 python3 方案失败，尝试 venv" >&2
  # 方案 2：系统 python3 + venv（仅当镜像带 ensurepip；否则 -m venv 直接失败，属预期）
  echo "[music21] [2] system python3 + venv ..."
  if python3 -m venv .venv-music21 >/dev/null 2>&1; then
    if install_pip .venv-music21/bin/python && probe_pkgs .venv-music21/bin/python; then
      echo "[music21] OK: venv 解析环境就绪"
      exit 0
    fi
  fi
  echo "[music21] WARN: music21 解析环境不可用，琴谱分析将使用内置 JS 解析器（网站构建继续）" >&2
) || {
  echo "[music21] WARN: 安装过程发生意外异常，已兜底跳过（网站构建继续）" >&2
}
M21_END=$(date +%s)
echo "[music21] M21_END $(date -d "@${M21_END}" '+%F %T') elapsed $(( M21_END - M21_START ))s"

echo "Bundling server with tsup..."
env ${BUILD_ENV} pnpm tsup src/server.ts --format cjs --platform node --target node24 --outDir dist --no-splitting --no-minify
echo "Build duration: $(( SECONDS - BUILD_START ))s"

# 内置 music21 解析器：生产运行容器没有 python3，深度解析只能靠这个自包含可执行文件，
# 必须随 dist/ 一起进入运行容器（dist/server.js 已证明会被带上）。
if [[ -x vendor/music21-analyze ]]; then
  mkdir -p dist/python
  cp vendor/music21-analyze dist/python/analyze
  chmod +x dist/python/analyze
  echo "OK: 已内置 music21 解析器 dist/python/analyze ($(du -h dist/python/analyze | cut -f1))"
else
  echo "WARN: 未找到 vendor/music21-analyze，深度解析将不可用（琴谱分析仍会走内置 JS 解析）" >&2
fi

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
