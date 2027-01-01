#!/bin/bash
# 卸载 CC 皮肤自启并移除 CC 注入（保留共享调试端口环境变量，不影响 dsh）。
set -uo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
bash "$ROOT/tools/uninstall-daemon.sh"
