#!/bin/bash
# 注入 CC 皮肤到 WorkBuddy。
# 用法：
#   ./tools/apply.sh          按 localStorage['wbcc.skin.mode']（默认 cc）
#   ./tools/apply.sh cc       强制切到 CC（自动让 dsh 让位，不杀 dsh 进程）
#   ./tools/apply.sh native   切回纯原生（摘掉 data-wbcc）
#
# 选窗口一律 CDP_APP=main|settings（按 windowAppId 匹配），绝不按 target 序号。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS="$ROOT/tools"
SKIN="$ROOT/skin"
cd "$TOOLS" || exit 1

PORT="${CDP_PORT:-9222}"
export CDP_PORT="$PORT"

if ! curl -s -m 2 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  echo "✘ CDP 端口 $PORT 不通（WorkBuddy 未带 WORKBUDDY_REMOTE_DEBUGGING_PORT 启动）。"
  exit 1
fi

MODE="${1:-}"
if [ -z "$MODE" ]; then
  MODE=$(CDP_APP=main node cdp.mjs eval "(localStorage.getItem('wbcc.skin.mode') || 'cc')" 2>/dev/null | tr -d '" \n')
  [ "$MODE" = "native" ] || MODE="cc"
fi
if [ "$MODE" = "dsh" ]; then
  # 先摘掉 CC（等同 native），再把活交给 dsh 项目的 apply.sh
  echo "→ 切到 dsh：先摘 CC，再调用 dsh 的 apply.sh"
  "$0" native >/dev/null 2>&1 || true
  DSH_DIR_PATH="${DSH_PROJ:-}"
  if [ -z "$DSH_DIR_PATH" ] || [ ! -f "$DSH_DIR_PATH/tools/apply.sh" ]; then
    for cand in "$(dirname "$ROOT")/workbuddy-skin-dsh" "$HOME/Projects/workbuddy-skin-dsh"; do
      if [ -f "$cand/tools/apply.sh" ]; then DSH_DIR_PATH="$(cd "$cand" && pwd)"; break; fi
    done
  fi
  DSH_APPLY="$DSH_DIR_PATH/tools/apply.sh"
  if [ -x "$DSH_APPLY" ]; then exec "$DSH_APPLY" dsh; fi
  echo "✘ 没找到 dsh 的 apply.sh（可用 DSH_PROJ=/path/to/workbuddy-skin-dsh 指定）"
  exit 1
fi
if [ "$MODE" != "cc" ] && [ "$MODE" != "native" ]; then
  echo "✘ 未知模式：$MODE（只支持 cc / dsh / native）"
  exit 1
fi

# 只数 renderer 页面：/json 里还有 iframe / service worker / about:blank 临时目标，数量会抖
count_pages() {
  curl -s -m 2 "http://127.0.0.1:$PORT/json/list" | python3 -c '
import json, sys
try:
    ts = json.load(sys.stdin)
    print(len([t for t in ts if t.get("type") == "page" and "app.asar/renderer" in (t.get("url") or "")]))
except Exception:
    print(0)
'
}
if [ "$(count_pages)" -eq 0 ]; then
  echo "✘ 没有可注入的 renderer 窗口"
  exit 1
fi

run_main() {
  local out
  if ! out=$(CDP_APP=main node cdp.mjs run "$1" 2>&1); then
    echo "✘ 注入 $(basename "$1") 失败：$out"
    return 1
  fi
}

if [ "$MODE" = "cc" ]; then
  echo "→ 主窗口：注入 CC 皮肤（dsh 让位）"
  CDP_APP=main node cdp.mjs run "$TOOLS/_dsh-standdown.js" >/dev/null || exit 1
  # _assets.css（build-assets.py 生成的图标/插图 data URI 变量）拼在 main.css 前面一起注入
  COMBINED="$(mktemp /tmp/wbcc-css.XXXXXX)"
  if [ -f "$SKIN/_assets.css" ]; then
    cat "$SKIN/_assets.css" "$SKIN/main.css" > "$COMBINED"
  else
    cat "$SKIN/main.css" > "$COMBINED"
  fi
  if ! CDP_APP=main node cdp.mjs css "$COMBINED"; then rm -f "$COMBINED"; exit 1; fi
  rm -f "$COMBINED"
  run_main "$SKIN/mode.js" || exit 1
  run_main "$SKIN/ime-smooth.js" || exit 1
  run_main "$SKIN/smooth-caret.js" || exit 1
  run_main "$SKIN/credits.js" || exit 1
  run_main "$SKIN/resize.js" || exit 1
  run_main "$SKIN/hide.js" || exit 1
  run_main "$SKIN/work-status.js" || exit 1
  run_main "$SKIN/status.js" || exit 1
  run_main "$SKIN/archive.js" || exit 1
  run_main "$SKIN/settings.js" || exit 1
  # 告诉页内设置页 dsh 皮肤所在目录（本机实际路径写进 localStorage，避免代码里写死 /Users/...）
  DSH_DIR_CAND="${DSH_PROJ:-}"
  if [ -z "$DSH_DIR_CAND" ] || [ ! -f "$DSH_DIR_CAND/skin/main.css" ]; then
    for cand in "$(dirname "$ROOT")/workbuddy-skin-dsh" "$HOME/Projects/workbuddy-skin-dsh"; do
      if [ -f "$cand/skin/main.css" ]; then DSH_DIR_CAND="$(cd "$cand" && pwd)"; break; fi
    done
  fi
  if [ -n "$DSH_DIR_CAND" ] && [ -f "$DSH_DIR_CAND/skin/main.css" ]; then
    DSH_URI="$(python3 -c 'import pathlib,sys,json; print(json.dumps(pathlib.Path(sys.argv[1]).as_uri() + "/"))' "$DSH_DIR_CAND")"
    CDP_APP=main node cdp.mjs eval "localStorage.setItem('wbcc.dsh.dir', $DSH_URI); 'ok'" >/dev/null 2>&1 || true
  fi
  # 若后续新增模块（hide.js / status.js / settings…），在这里按依赖顺序追加 run_main

  if CDP_APP=settings node cdp.mjs eval "1" >/dev/null 2>&1; then
    echo "→ 设置窗口：补 CC 主题卡"
    CDP_APP=settings node cdp.mjs run "$SKIN/switch.js" >/dev/null 2>&1 || true
  fi
  # 文档/图片预览 iframe（markdown-shared-guest / miora-viewer）是 OOPIF，主文档 CSS 进不去：
  # 先立即注入一次保证当下生效，再拉起持续 watcher，后续新开预览 iframe 自动补注入（切原生/dsh 自动退出）
  node "$TOOLS/iframe-css.mjs" 2>&1 | tail -1 || true
  node "$TOOLS/iframe-watch.mjs" 2>&1 || true
  echo "✔ CC 皮肤已注入（data-wbcc 生效中）"
else
  echo "→ 切回纯原生（只清理 CC，不改动 dsh 模块）"
  CLEAN="(() => {
    try { window.__wbccStatus?.destroy?.(); window.__wbccStatus = null; } catch (e) {}
    try { window.__wbccMode?.setMode('native'); } catch (e) {}
    try { window.__wbccMode?.destroy?.(); } catch (e) {}
    window.__wbccMode = null;
    document.documentElement.removeAttribute('data-wbcc');
    try { localStorage.setItem('wbcc.skin.mode', 'native'); } catch (e) {}
    return 'native';
  })()"
  CDP_APP=main node cdp.mjs eval "$CLEAN" >/dev/null || exit 1
  node "$TOOLS/iframe-watch.mjs" --stop >/dev/null 2>&1 || true
  node "$TOOLS/iframe-css.mjs" --remove >/dev/null 2>&1 || true
  echo "✔ 已切回原生（样式标签仍在 DOM 但已全部失活；彻底清理请跑 restore.sh）"
fi
