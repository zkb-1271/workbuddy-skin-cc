#!/bin/bash
# CC 皮肤自检（全程只读，不注入、不改状态）。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LABEL="com.wbcc-skin.agent"
DSH_LABEL="com.dsh-skin.agent"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
PORT="${CDP_PORT:-9222}"
BUNDLE_ID="com.tencent.workbuddy.mac"
export CDP_PORT="$PORT"

ok(){ printf "  ✔ %s\n" "$1"; }
no(){ printf "  ✘ %s\n" "$1"; }
warn(){ printf "  ▲ %s\n" "$1"; }

echo "== WorkBuddy CC 皮肤 · 自检（只读） =="

echo "[1] WorkBuddy 进程"
PID=$(lsappinfo list 2>/dev/null | grep -A4 "bundleID=\"$BUNDLE_ID\"" | grep -oE 'pid = [0-9]+' | head -1 | grep -oE '[0-9]+')
if [ -n "${PID:-}" ]; then ok "在运行（PID=${PID}）"; else no "没在运行"; fi

echo "[2] 调试端口 $PORT"
if curl -s -m 1 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then ok "端口通"; else no "端口不通（注入/截图均不可用）"; fi

echo "[3] LaunchAgent（两套皮肤状态）"
launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1 && ok "CC LaunchAgent 已加载" || warn "CC LaunchAgent 未加载（手动 apply.sh 预览不需要它）"
[ -f "$PLIST" ] && ok "CC plist 存在" || true
launchctl print "gui/$(id -u)/$DSH_LABEL" >/dev/null 2>&1 && warn "dsh LaunchAgent 也在运行（CC apply 会通过 wbds.skin.mode=native 让其退让）" || ok "dsh LaunchAgent 未运行"

echo "[4] 页面皮肤状态与渲染帧率"
if curl -s -m 1 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  cd "$ROOT" || exit 1
  CDP_APP=main node "$ROOT/tools/cdp.mjs" eval "(() => ({ ccAttr: document.documentElement.hasAttribute('data-wbcc'), dshAttr: document.documentElement.getAttribute('data-wbskin'), ccMode: localStorage.getItem('wbcc.skin.mode'), dshMode: localStorage.getItem('wbds.skin.mode'), ccCss: !!document.getElementById('wb-cc-skin'), dshCss: !!document.getElementById('wb-dsh-skin'), ccModule: typeof window.__wbccMode }))()"
  FPS=$(CDP_APP=main node "$ROOT/tools/cdp.mjs" eval "new Promise(res => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(Math.round(n * 1000 / (performance.now() - t0))); }; requestAnimationFrame(tick); })" 2>/dev/null | tr -d ' \n')
  echo "  主窗口近 1s rAF 帧率 ≈ ${FPS:-?} fps（<20fps 说明有残留 rAF 循环或重注入叠加，需排查）"
fi

echo "[5] 最近 CC daemon 日志"
if [ -f "$HOME/.wbcc-skin/logs/daemon.log" ]; then
  tail -6 "$HOME/.wbcc-skin/logs/daemon.log" | sed 's/^/  /'
else
  warn "还没有 CC daemon 日志（未安装自启时属正常）"
fi
