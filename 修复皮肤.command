#!/bin/bash
# 双击即可：重装 CC 守护进程 + 带调试端口重启 WorkBuddy（会中断当前会话，历史不丢）。
cd "$(dirname "$0")" || exit 1
clear
echo "== CC 皮肤 · 修复（重启 WorkBuddy） =="
echo
bash ./install.sh --relaunch
echo
echo "----------------------------------------"
echo "完成。可以关掉这个窗口了。"
read -r -n 1 -s -p "按任意键关闭…"
echo
