#!/bin/bash
# 安装 CC 皮肤 LaunchAgent（开机自启 + 自动补注入）。
# 必须在系统「终端」App 里由用户执行 —— IDE/agent 沙箱无 launchctl bootstrap 权限。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LABEL="com.wbcc-skin.agent"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DAEMON="${ROOT}/tools/daemon.sh"
LOGDIR="$HOME/.wbcc-skin/logs"
PORT=9222
UID_NUM=$(id -u)
DSH_LABEL="com.dsh-skin.agent"

echo "== WorkBuddy CC 皮肤 · 开机自启安装 =="

if [ ! -f "/Applications/WorkBuddy.app/Contents/MacOS/Electron" ]; then
  echo "✘ 找不到 WorkBuddy：/Applications/WorkBuddy.app"
  exit 1
fi

NODE_BIN=$(command -v node 2>/dev/null || true)
if [ -z "$NODE_BIN" ]; then
  # 兜底用 WorkBuddy 自带 Node 22
  NODE_BIN=$(ls -d "$HOME"/.workbuddy/binaries/node/versions/*/bin/node 2>/dev/null | head -1 || true)
fi
if [ -z "$NODE_BIN" ]; then
  echo "✘ PATH 里没有 node（需要 Node ≥22 以使用内建 WebSocket）。"
  exit 1
fi
NODE_DIR=$(dirname "$NODE_BIN")
echo "· node: $NODE_BIN"
echo "· 项目: $ROOT"

# CC 设为默认开机自启：若 dsh 的 LaunchAgent 已装，停掉并移走（保留备份），保证登录只拉起 CC
if launchctl print "gui/$UID_NUM/$DSH_LABEL" >/dev/null 2>&1 || [ -f "$HOME/Library/LaunchAgents/$DSH_LABEL.plist" ]; then
  echo "· 检测到 dsh 皮肤 LaunchAgent（${DSH_LABEL}）：CC 设为默认自启，停用 dsh 自启…"
  launchctl bootout "gui/$UID_NUM/$DSH_LABEL" 2>/dev/null || true
  if [ -f "$HOME/Library/LaunchAgents/$DSH_LABEL.plist" ]; then
    mkdir -p "$HOME/.wbcc-skin"
    mv -f "$HOME/Library/LaunchAgents/$DSH_LABEL.plist" "$HOME/.wbcc-skin/retired-$DSH_LABEL.plist" \
      || rm -f "$HOME/Library/LaunchAgents/$DSH_LABEL.plist"
  fi
  echo "  已停用 dsh 自启（备份在 ~/.wbcc-skin/retired-${DSH_LABEL}.plist；dsh 本体保留，可在 CC 设置里随时切换，恢复 dsh 自启重跑 dsh 的 install.sh）"
fi

chmod +x "$DAEMON" "$ROOT/tools/apply.sh" "$ROOT/tools/restore.sh" "$ROOT/tools/use-dsh.sh" \
  "$ROOT/tools/relaunch-quick.sh" "$ROOT/tools/cdp-relaunch.sh" 2>/dev/null
mkdir -p "$LOGDIR" "$HOME/.wbcc-skin/state" "$HOME/Library/LaunchAgents"

cat >"$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$DAEMON</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>2</integer>
  <key>ThrottleInterval</key><integer>1</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StandardOutPath</key><string>$LOGDIR/daemon.out</string>
  <key>StandardErrorPath</key><string>$LOGDIR/daemon.err</string>
  <!-- 切勿加 ProcessType=Background：会走 xpcproxy 派生，开机登录时可能永远卡在 xpcproxy、execs=0 -->
  <key>LowPriorityIO</key><true/>
  <key>Nice</key><integer>5</integer>
</dict>
</plist>
PLIST_EOF

echo "· plist: $PLIST"
launchctl bootout "gui/$UID_NUM/$LABEL" 2>/dev/null || true

if ! launchctl bootstrap "gui/$UID_NUM" "$PLIST" 2>/dev/null; then
  if ! launchctl load -w "$PLIST" 2>/dev/null; then
    echo "✘ 注册 LaunchAgent 失败。请在系统「终端」App 里 cd 到本目录运行 ./install.sh"
    exit 1
  fi
fi
if ! launchctl print "gui/$UID_NUM/$LABEL" >/dev/null 2>&1; then
  echo "✘ LaunchAgent 没有真正挂上（常见于 IDE / 沙箱内运行）。请在系统「终端」App 重跑 ./install.sh"
  exit 1
fi
echo "· 已注册 LaunchAgent"

if launchctl setenv WORKBUDDY_REMOTE_DEBUGGING_PORT "$PORT" 2>/dev/null; then
  echo "· 已设置会话环境变量 WORKBUDDY_REMOTE_DEBUGGING_PORT=$PORT"
fi

# 写入初始模式，让首轮 daemon 知道要激活 CC
bash "$DAEMON" || true
echo "✔ 自启安装完成。若 WorkBuddy 当前未带端口，需 Cmd+Q 后重开一次（或跑 ./install.sh --relaunch）。"
