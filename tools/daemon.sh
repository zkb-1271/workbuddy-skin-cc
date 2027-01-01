#!/bin/bash
# WorkBuddy CC 皮肤守护进程（默认不安装；只有用户显式跑 ./install.sh 才启用）
#
# 由 LaunchAgent 周期拉起（StartInterval=2，launchd 实际可能节流为 ~8s），每轮判断完即退出。
# 安全约定（从 dsh 踩坑沉淀）：
#   1. 所有外部命令用 run_to 套超时；整脚本 perl alarm 120s 硬超时，防 job 卡 never exited
#   2. 主进程 PID 只用 lsappinfo（5.13 起 argv[0]="Electron"，pgrep -f 路径必失败）
#   3. 有会话 status='working' 时绝不自动重启 WorkBuddy
#   4. 窗口数只数 app.asar/renderer（防 iframe/worker 抖动触发重注入叠 rAF 循环）
#   5. 只在「CC 是活跃皮肤」（wbcc.skin.mode=cc 且 wbds.skin.mode=native）时自愈注入；
#      用户选了 dsh 或 native，CC daemon 绝不抢回来。
set -uo pipefail

if [ -z "${WBCC_ALARMED:-}" ]; then
  export WBCC_ALARMED=1
  exec perl -e 'alarm 120; exec @ARGV' /bin/bash "$0" "$@"
fi

PORT=9222
PROJ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE="$HOME/.wbcc-skin/state"
LOG="$HOME/.wbcc-skin/logs/daemon.log"
DB="$HOME/.workbuddy/workbuddy.db"
mkdir -p "$STATE" "$(dirname "$LOG")"

. "$PROJ/tools/lib.sh"

log() { echo "$(date '+%F %T') $*" >>"$LOG"; }
state_get() { cat "$STATE/$1" 2>/dev/null; }
state_set() { printf '%s' "$2" >"$STATE/$1"; }
notify() { run_to 5 osascript -e "display notification \"$1\" with title \"$2\"" >/dev/null 2>&1 || true; }

busy_with_work() {
  [ -f "$DB" ] || return 1
  local n
  n=$(run_to 5 /usr/bin/sqlite3 -readonly "$DB" \
    "select count(*) from sessions where status='working' and deleted_at is null;" 2>/dev/null | tr -d ' \n')
  [ -n "${n:-}" ] && [ "$n" -gt 0 ] 2>/dev/null
}

ensure_env() {
  local cur err
  cur=$(run_to 5 launchctl getenv WORKBUDDY_REMOTE_DEBUGGING_PORT 2>/dev/null)
  [ "${cur:-}" != "$(state_get env-value)" ] && state_set env-value "${cur:-}"
  [ "${cur:-}" = "$PORT" ] && return 0
  err=$(run_to 5 launchctl setenv WORKBUDDY_REMOTE_DEBUGGING_PORT "$PORT" 2>&1)
  if [ -z "${err:-}" ]; then log "setenv -> $PORT";
  elif [ "$(state_get setenv-err)" != "$err" ]; then log "setenv 失败：$err"; state_set setenv-err "$err"; fi
}

handle_no_port() {
  local now pid_seen seen_pid seen_ts up boot up_sys boot_done last
  now=$(date +%s)
  pid_seen=$(state_get pid-seen)
  seen_pid=${pid_seen%% *}
  seen_ts=${pid_seen##* }
  if [ "$seen_pid" != "$PID" ] || [ -z "${seen_ts:-}" ]; then
    state_set pid-seen "$PID $now"
    seen_ts=$now
  fi
  up=$((now - seen_ts))
  boot=$(wb_boot)
  up_sys=""
  [ -n "${boot:-}" ] && up_sys=$((now - boot))
  boot_done=$(state_get last-boot-relaunch)
  last=$(state_get last-relaunch); last=${last:-0}

  local should=0
  [ "$up" -lt 60 ] && should=1
  if [ -n "${up_sys:-}" ] && [ "$up_sys" -lt 900 ] && [ "$boot_done" != "$boot" ]; then should=1; fi

  if [ "$should" = 1 ] && [ $((now - last)) -gt 120 ]; then
    if busy_with_work; then log "有会话正在运行，暂不自动重启（等它跑完）"; exit 0; fi
    log "启动未带端口（up=${up}s），自动带端口重启一次"
    state_set last-relaunch "$now"
    [ "$up" -ge 60 ] && state_set last-boot-relaunch "$boot"
    notify "正在重启 WorkBuddy 以启用 CC 皮肤，历史记录不会丢" "CC 皮肤"
    # 前台跑完：launchd 短命 job 里 nohup & 的子进程会被回收
    run_to 25 bash "$PROJ/tools/relaunch-quick.sh" || true
    exit 0
  fi

  local last_warn now_i
  last_warn=$(state_get warn-ts); last_warn=${last_warn:-0}; now_i=$(date +%s)
  if [ $((now_i - last_warn)) -gt 1800 ]; then
    log "WorkBuddy (PID=$PID) 未带调试端口运行（已运行 ${up}s），仅提示不擅自杀进程。"
    state_set warn-ts "$now_i"
  fi
  exit 0
}

count_windows() {
  curl -s -m 1 "http://127.0.0.1:$PORT/json" 2>/dev/null | python3 -c '
import json, sys
try:
    ts = json.load(sys.stdin)
    print(len([t for t in ts if t.get("type") == "page" and "app.asar/renderer" in (t.get("url") or "")]))
except Exception:
    print(0)
' 2>/dev/null || echo 0
}

cc_wants_active() {
  local pair
  pair=$(cd "$PROJ/tools" && run_to 6 env CDP_APP=main node cdp.mjs eval \
    "[localStorage.getItem('wbcc.skin.mode') || 'cc', localStorage.getItem('wbds.skin.mode') || 'dsh'].join('|')" 2>/dev/null | tr -d '" \n' || true)
  [ "$pair" = "cc|native" ]
}

health_check() {
  local now last health hattr hcss
  now=$(date +%s)
  last=$(state_get health-ts); last=${last:-0}
  [ $((now - last)) -ge 4 ] || return 0
  state_set health-ts "$now"

  cc_wants_active || return 0

  health=$(cd "$PROJ/tools" && run_to 8 env CDP_APP=main node cdp.mjs eval \
    "(() => { const a = document.documentElement.hasAttribute('data-wbcc') ? 1 : 0; const c = document.getElementById('wb-cc-skin') ? 1 : 0; return a + '|' + c; })()" \
    2>/dev/null | tr -d '"' | tr -d ' \n' || true)
  hattr=$(echo "$health" | cut -d'|' -f1)
  hcss=$(echo "$health" | cut -d'|' -f2)
  if [ "$hattr" != "1" ] || [ "$hcss" != "1" ]; then
    log "健康检查：CC 皮肤不完整（attr=$hattr css=$hcss），重新注入"
    rm -f "$STATE/signature"
  else
    # CC 样式完整时也顺手给新出现的文档/图片预览 OOPIF 补 iframe CSS（幂等、内容相同不重写）
    run_to 10 node "$PROJ/tools/iframe-css.mjs" >/dev/null 2>&1 || true
  fi

  # 设置窗口 CC 卡补挂（窗口刚开 React 尚未渲染网格，首次注入常落空）
  local set_state
  set_state=$(cd "$PROJ/tools" && run_to 6 env CDP_APP=settings node cdp.mjs eval "typeof window.__wbccSwitch" 2>/dev/null | tr -d '" \n' || true)
  if [ "$set_state" = "undefined" ]; then
    ( cd "$PROJ/tools" && run_to 12 env CDP_APP=settings node cdp.mjs run ../skin/switch.js >/dev/null 2>&1 ) \
      && log "健康检查：设置窗口补注入 CC 主题卡"
  fi
}

handle_open_port() {
  local win_count signature
  win_count=$(count_windows)
  signature="$PID-$win_count"
  health_check
  [ "$(state_get signature)" = "$signature" ] && exit 0

  # 只有用户想让 CC 激活时才在签名变化时注入（防止 dsh 激活时 CC 插一脚）
  if ! cc_wants_active; then exit 0; fi
  cd "$PROJ" || exit 0
  if run_to 45 ./tools/apply.sh cc >>"$LOG" 2>&1; then
    state_set signature "$signature"
    rm -f "$STATE/warn-ts"
    log "已注入 PID=$PID windows=$win_count"
  else
    log "注入失败 PID=$PID windows=$win_count（下轮重试）"
  fi
}

ensure_env
PID=$(wb_pid)
if [ -z "${PID:-}" ]; then exit 0; fi
if ! curl -s -m 1 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  handle_no_port
fi
handle_open_port
