#!/bin/bash
# 退出 WorkBuddy → 带调试端口重新拉起 → 轮询确认 CDP 就绪（手动场景用）。
# ⚠️ 会中断当前正在跑的 agent 会话！绝不要在 agent 自己的回合里擅自执行。
set -u
PORT="${PORT:-9222}"
APP="${WORKBUDDY_APP:-/Applications/WorkBuddy.app}"
BIN="$APP/Contents/MacOS/Electron"
LOG="$HOME/.wbcc-skin/logs/relaunch.log"
mkdir -p "$(dirname "$LOG")"

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
exec >>"$LOG" 2>&1

echo "===== $(date '+%F %T') cdp-relaunch 启动 (pid $$) ====="
echo "→ 退出 WorkBuddy"
run_to 8 osascript -e 'tell application "WorkBuddy" to quit' >/dev/null 2>&1 || true
for _ in $(seq 1 30); do
  [ -z "$(wb_pid)" ] && break
  sleep 0.5
done
if [ -n "$(wb_pid)" ]; then
  P=$(wb_pid)
  run_to 5 kill "$P" >/dev/null 2>&1 || true
  sleep 3
fi
if [ -n "$(wb_pid)" ]; then
  echo "✘ 无法退出 WorkBuddy，中止。请手动 Cmd+Q 后重试。"
  exit 1
fi

wait_cdp() {
  for _ in $(seq 1 "${1:-60}"); do
    if curl -s -m 1 "http://127.0.0.1:$PORT/json/version" 2>/dev/null | grep -q webSocketDebuggerUrl; then return 0; fi
    sleep 0.5
  done
  return 1
}
report_ok() {
  echo "✔ CDP 就绪: http://127.0.0.1:$PORT（$(date '+%F %T')）"
  exit 0
}

echo "→ 方式一：内联环境变量 + 直接执行 Electron 二进制"
nohup env WORKBUDDY_REMOTE_DEBUGGING_PORT="$PORT" "$BIN" >/tmp/wb-cc-cdp-stdout.log 2>&1 &
disown 2>/dev/null || true
if wait_cdp 60; then report_ok; fi

echo "→ 方式二：launchctl setenv + open -a"
run_to 5 launchctl setenv WORKBUDDY_REMOTE_DEBUGGING_PORT "$PORT" 2>/dev/null
P=$(wb_pid)
[ -n "$P" ] && run_to 5 kill "$P" >/dev/null 2>&1
sleep 2
run_to 8 open -a "$APP" >/dev/null 2>&1
if wait_cdp 40; then report_ok; fi

echo "✘ 两种方式都未等到 CDP，请查看 $LOG"
exit 1
