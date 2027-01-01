#!/bin/bash
# 轻量重启（供 daemon 在安全窗口内前台调用，最多 ~8 秒）。
set -u
PORT="${PORT:-9222}"
APP="${WORKBUDDY_APP:-/Applications/WorkBuddy.app}"
LOG="$HOME/.wbcc-skin/logs/relaunch.log"
mkdir -p "$(dirname "$LOG")"

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"

echo "===== $(date '+%F %T') 快速重启 =====" >>"$LOG"
run_to 5 launchctl setenv WORKBUDDY_REMOTE_DEBUGGING_PORT "$PORT" 2>/dev/null
run_to 6 osascript -e 'tell application "WorkBuddy" to quit' >/dev/null 2>&1 || true

for _ in $(seq 1 16); do
  P=$(wb_pid)
  [ -z "$P" ] && break
  kill -0 "$P" 2>/dev/null || break
  sleep 0.5
done
P=$(wb_pid)
[ -n "$P" ] && run_to 5 kill "$P" 2>/dev/null
sleep 1

run_to 8 open -a "$APP" >/dev/null 2>&1
echo "→ 已重新拉起（env=$(launchctl getenv WORKBUDDY_REMOTE_DEBUGGING_PORT)）" >>"$LOG"
exit 0
