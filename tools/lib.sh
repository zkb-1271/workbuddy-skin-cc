#!/bin/bash
# WorkBuddy CC 皮肤脚本共用工具（由 daemon.sh / relaunch-quick.sh / cdp-relaunch.sh source）。

BUNDLE_ID="com.tencent.workbuddy.mac"

# macOS 无 timeout(1)：用 perl alarm 给外部命令套硬超时，防 launchd job 卡成 never exited。
run_to() {
  local secs="$1"; shift
  perl -e 'alarm shift; exec @ARGV' "$secs" "$@"
}

# 主进程 PID：统一走 lsappinfo。不能用 pgrep -f 匹配可执行路径——
# 5.13 起主进程 argv[0] 只有 "Electron"，不含 /Applications/... 前缀，pgrep 永远空。
wb_pid() {
  lsappinfo list 2>/dev/null \
    | grep -A4 "bundleID=\"$BUNDLE_ID\"" \
    | grep -oE 'pid = [0-9]+' \
    | head -1 \
    | grep -oE '[0-9]+'
}

# 开机时间戳（epoch 秒）。sysctl 输出里 "usec = ..." 也含 "sec = "，必须整词匹配并取第一个。
wb_boot() {
  sysctl -n kern.boottime 2>/dev/null | grep -o 'sec = [0-9]*' | head -1 | grep -o '[0-9]*'
}
