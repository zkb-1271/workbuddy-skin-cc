#!/bin/bash
# 彻底清理 CC 注入，回到无 CC 状态。
# 注意：本脚本只清理 CC 自身，不碰 dsh 的模块、样式和 LaunchAgent；
#       若当前 dsh 处于让位状态（wbds.skin.mode=native），界面会呈现为纯原生。
# 想一键回到 dsh 皮肤请用：./tools/use-dsh.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/tools" || exit 1

# 停掉 iframe 持续注入 worker（防它稍后重跑补样式）
node iframe-watch.mjs --stop >/dev/null 2>&1 || true

PORT="${CDP_PORT:-9222}"
export CDP_PORT="$PORT"
if ! curl -s -m 2 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  echo "CDP 未开启；CC 为内存态注入，重启 WorkBuddy 后本就不残留。"
  exit 0
fi

CLEAN="(() => {
  for (const k of ['__wbccMode', '__wbccSwitch']) {
    try { window[k]?.destroy?.(); } catch (e) {}
    try { window[k] = null; } catch (e) {}
  }
  // 兜底停掉后续可能新增的 CC 模块（统一命名 __wbcc*）
  for (const k of Object.keys(window)) {
    if (k.startsWith('__wbcc') && window[k] && typeof window[k].destroy === 'function') {
      try { window[k].destroy(); } catch (e) {}
      try { window[k] = null; } catch (e) {}
    }
  }
  ['wb-cc-skin', 'wbcc-theme-style', 'wbcc-theme-cell', 'wbcc-resize-handle', 'wbcc-credits', 'wbcc-settings'].forEach(id => document.getElementById(id)?.remove());
  document.querySelectorAll('[data-wbcc-hide]').forEach(el => el.removeAttribute('data-wbcc-hide'));
  document.querySelectorAll('.wbcc-row-gear').forEach(el => el.remove());
  document.querySelectorAll('[data-wbcc-md-card]').forEach(el => el.removeAttribute('data-wbcc-md-card'));
  document.documentElement.removeAttribute('data-wbcc');
  try { localStorage.setItem('wbcc.skin.mode', 'native'); } catch (e) {}
  return 'restored';
})()"

echo "→ 主窗口"
CDP_APP=main node cdp.mjs eval "$CLEAN" && echo "   已清理 CC"
if CDP_APP=settings node cdp.mjs eval "1" >/dev/null 2>&1; then
  echo "→ 设置窗口"
  CDP_APP=settings node cdp.mjs eval "$CLEAN" >/dev/null 2>&1 && echo "   已清理 CC"
fi
node iframe-css.mjs --remove >/dev/null 2>&1 || true
echo "✔ CC 已完全移除（无样式、无 CC DOM、无 CC 监听残留）"
