#!/bin/bash
# 卸载 CC 皮肤自启并清理 CC 注入。
# 注意：绝不 launchctl unsetenv WORKBUDDY_REMOTE_DEBUGGING_PORT ——
#       9222 环境变量与 dsh 皮肤 / 其它 CDP 调试共用，撤掉会让 dsh 重启后丢端口。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LABEL="com.wbcc-skin.agent"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
UID_NUM=$(id -u)

echo "== 卸载 CC 皮肤自启 =="
launchctl bootout "gui/$UID_NUM/$LABEL" 2>/dev/null && echo "· 已停止 LaunchAgent" || echo "· LaunchAgent 未在运行"
if [ -f "$PLIST" ]; then rm -f "$PLIST" && echo "· 已删除 plist"; fi
rm -rf "$HOME/.wbcc-skin/state"

echo "== 清理 CC 注入 =="
bash "$ROOT/tools/restore.sh" || true
echo "✔ 已卸载 CC（保留共享调试端口环境变量；若确认不再需要，可手动 launchctl unsetenv WORKBUDDY_REMOTE_DEBUGGING_PORT）"
