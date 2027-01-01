#!/bin/bash
# 双击即可：把 CC 设为默认开机自启（注册 LaunchAgent、停用 dsh 自启、立即注入 CC 皮肤，不重启 WorkBuddy）。
cd "$(dirname "$0")" || exit 1
clear
echo "== WorkBuddy CC 皮肤 · 安装开机自启 =="
echo
bash ./tools/install-daemon.sh
rc=$?
if [ "$rc" = "0" ]; then
  bash ./tools/apply.sh cc
fi
echo
echo "----------------------------------------"
if [ "$rc" = "0" ]; then
  echo "完成。以后登录 / 重启 WorkBuddy 都会自动挂 CC 皮肤。可以关掉这个窗口了。"
else
  echo "自启未注册成功，请查看上面提示。"
fi
read -r -n 1 -s -p "按任意键关闭…"
echo
