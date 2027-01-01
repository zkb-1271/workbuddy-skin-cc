#!/bin/bash
# 从 CC 一键切回 dsh 皮肤（用于两套皮肤对比 / 回退）。
# 原理：先完整清理 CC（并置 wbcc.skin.mode='native'），再调用 dsh 自己的 apply.sh dsh。
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# dsh 目录解析顺序：环境变量 DSH_PROJ → 与 CC 同级目录 ../workbuddy-skin-dsh → ~/Projects/workbuddy-skin-dsh
if [ -z "${DSH_PROJ:-}" ] || [ ! -f "${DSH_PROJ:-}/tools/apply.sh" ]; then
  for cand in "$(dirname "$ROOT")/workbuddy-skin-dsh" "$HOME/Projects/workbuddy-skin-dsh"; do
    if [ -f "$cand/tools/apply.sh" ]; then DSH_PROJ="$(cd "$cand" && pwd)"; break; fi
  done
fi
export DSH_PROJ

if [ ! -f "$DSH_PROJ/tools/apply.sh" ]; then
  echo "✘ 找不到 dsh 项目：$DSH_PROJ（可用 DSH_PROJ=/path/to/workbuddy-skin-dsh 指定）"
  exit 1
fi

bash "$ROOT/tools/restore.sh" || true
# restore.sh 把 wbcc.skin.mode 设成了 native；dsh 的 apply.sh dsh 会写 wbds.skin.mode='dsh' 并重挂全部模块
bash "$DSH_PROJ/tools/apply.sh" dsh
