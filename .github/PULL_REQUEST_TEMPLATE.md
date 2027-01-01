## 这个 PR 做了什么

<!-- 一句话说明；如果是修样式，写清是哪个区域/哪条规则 -->

## 类型

- [ ] 修 bug
- [ ] 样式调整（颜色 / 字体 / 间距 / 弹窗）
- [ ] 新功能（设置页可调项、界面模块）
- [ ] 安装 / 卸载 / 守护进程
- [ ] 文档

## 自测清单

- [ ] 在真实 WorkBuddy 上跑过：`./tools/apply.sh cc` 注入生效，且切换 native 再切回正常
- [ ] 关掉皮肤后（`./tools/restore.sh`）界面回到原生，无多余常驻 DOM
- [ ] `bash -n install.sh uninstall.sh tools/*.sh` 通过
- [ ] `node --check skin/*.js tools/*.mjs` 通过
- [ ] 新增 CSS 规则以 `:root[data-wbcc]` 开头，并兼容 `:root[data-wbcc].dark` 深色令牌
- [ ] 没有提交个人信息或硬编码本机绝对路径（如 `/Users/...`），截图里没有账号 / 隐私会话内容
- [ ] 涉及行为或外观变化时同步更新了 README

## 截图 / 录屏

<!-- 样式类改动请贴浅色 + 深色前后对比 -->

## 已知限制

<!-- 比如：只在 WorkBuddy 5.13.2 实测；依赖的类名可能在下次更新变掉 -->
