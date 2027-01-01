#!/bin/bash
# CC 皮肤一键安装（装 LaunchAgent + 注入 CC 皮肤）。
# 只想临时预览、不装后台自启：直接用 ./tools/apply.sh cc 即可（推荐开发期这么做）。
set -uo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT" || exit 1

echo "== WorkBuddy CC 皮肤 · 安装 =="
if [ "$(uname)" != "Darwin" ]; then echo "✘ 目前只支持 macOS"; exit 1; fi

if ! command -v node >/dev/null 2>&1; then
  if ls -d "$HOME"/.workbuddy/binaries/node/versions/*/bin/node >/dev/null 2>&1; then
    NODE_DIR=$(dirname "$(ls -d "$HOME"/.workbuddy/binaries/node/versions/*/bin/node | head -1)")
    export PATH="$NODE_DIR:$PATH"
  else
    echo "✘ 需要 Node ≥22（或 WorkBuddy 自带 Node）在 PATH 中"; exit 1
  fi
fi

bash tools/install-daemon.sh || exit 1

if ! curl -s -m 2 "http://127.0.0.1:${CDP_PORT:-9222}/json/version" >/dev/null 2>&1; then
  echo "⚠ 当前 WorkBuddy 未带调试端口运行。"
  if [ "${1:-}" = "--relaunch" ]; then
    echo "→ 重启 WorkBuddy（会中断当前会话！）"
    bash tools/cdp-relaunch.sh || exit 1
  else
    echo "  请 Cmd+Q 退出 WorkBuddy 后重开；或执行 ./install.sh --relaunch。"
    exit 0
  fi
fi

bash tools/apply.sh cc
echo "✔ 安装完成。切回 dsh：./tools/use-dsh.sh ；彻底卸载 CC：./uninstall.sh"
