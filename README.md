# workbuddy-skin-cc

**把 WorkBuddy 换成一张暖纸桌面：Claude Code 式的纸墨风 + 手绘小插图。**

参照 Claude Code 的 **Paper & Ink（纸与墨）** 视觉语言，把 WorkBuddy 的主界面、会话流、输入框、
首页、侧栏以及各类弹窗整套重做成暖纸深墨风：米纸底、发丝线、衬线标题与正文、陶红点缀，
外加一套自绘的手绘图标与首页小插图。功能一个没改，只换一张你愿意整天开着的皮。

非官方项目 · 运行时内存注入 · 不改官方任何文件 · 一键还原

![lint](https://github.com/zkb-1271/workbuddy-skin-cc/actions/workflows/lint.yml/badge.svg)

> 与腾讯 / WorkBuddy / Anthropic 团队无关。安装前请先读下面的「⚠️ 风险」一节。

---

## 界面

<p align="center">
  <img src="docs/screenshots/01-overview.png" width="920" alt="浅色 Daylight：侧栏、会话流、工具调用与输入框">
</p>
<p align="center"><sub>浅色 Daylight · 侧栏 / 会话流 / 工具调用圆点与缩进 / 输入框</sub></p>

<p align="center">
  <img src="docs/screenshots/02-home.png" width="920" alt="浅色首页：五枚手绘插图与大标题">
</p>
<p align="center"><sub>首页 · 五枚手绘小插图 + 衬线大标题，宽度贴合输入框</sub></p>

<p align="center">
  <img src="docs/screenshots/03-dark.png" width="920" alt="深色 Midnight：暖深棕底与珊瑚强调色">
</p>
<p align="center"><sub>深色 Midnight · 跟随 WorkBuddy 原生浅色 / 深色切换</sub></p>

## 它做了什么

- **浅色 Daylight / 深色 Midnight 双主题**：跟随 WorkBuddy 原生「外观」设置自动切换，不用手动维护两套皮肤
- **统一色板与描边**：画布 `#F7F1E5` 暖纸底、暖白卡片 `#FFFDF8`、陶红强调 `#AD4929`；侧栏与画布同色，只靠细线分隔
- **字体层级**：标题与回复正文用衬线（可在设置页切回无衬线），UI 控件用无衬线，代码与工具调用行用等宽
- **Claude Code 终端细节**：工具调用前置珊瑚圆点 `●` + 等宽标题，展开明细带 `⎿` 缩进，思考标题带 `✻`
- **手绘图标族**：侧栏入口、文件夹、「最近 / 分组」题注、首页标题上方五枚插图均为暖色手绘风素材
- **全局弹窗统一暖纸**：Toast、Tooltip、右键菜单、下拉框、Alert 横幅、TDesign / OneID 弹窗统一收敛到暖纸卡底 + 陶红 / 语义暖色，去掉冷蓝、纯白与荧光绿
- **中文输入法打字优化（学习 ZCode IME 策略）**：拼音候选组合期间皮肤侧扫描/补挂/轮询全部挂起并在 `compositionend` 后合并执行一次；侧栏观察器只响应侧栏自身节点变化，输入框打字零侧栏重活；输入框文字无 transition 拖尾
- **统一的侧栏交互**：所有入口、会话行、分组文件夹、查看更多行采用一致的悬浮内缩（12px）、高度（34px）与圆角（10px），选中行为陶红淡底 + 细描边
- **会话行悬停两段式归档**：鼠标移到会话行上，右侧浮现归档图标 → 点一下变陶红「确认」药丸 → 再点一次才真正归档（4 秒不点或点别处自动取消），走官方 `wb.conversations.archive` 同步本地与云端；置顶/重命名/删除等仍用原生右键菜单
- **侧栏底部积分条**：常驻「总积分 / 今日消耗」（只读展示），点数字静默刷新，右侧一键进设置
- **自建设置页（秒开）**：`⌘⇧,` 或点积分条「设置」打开，19 栏导航（通用 / 外观 / 对话流 / 快捷键 / 个人主页 / 套餐与积分 / 数据管理等）
- **正文宽度可拖拽**：对话正文右缘有细手柄，拖动调宽（520–1400px），双击恢复默认 800px
- **首页打磨**：纯英文衬线大标题 `What should we build in Claude Code?`（字号按输入框实测宽度自适应），干净无多余副标题与推荐列表

## 色板速览

| 令牌 | 浅色 Daylight | 深色 Midnight |
|---|---|---|
| 主画布 `--wbcc-bg` | `#F7F1E5` | `#2A1E16` |
| 侧栏 `--wbcc-sidebar` | `#F7F1E5`（同画布） | `#21170F` |
| 卡片 `--wbcc-card` | `#FFFDF8` | `#37291F` |
| 主文字 `--wbcc-ink` | `#3E2A1E` | `#F7F1E5` |
| 强调 `--wbcc-accent` | `#AD4929`（陶红） | `#D97757`（珊瑚） |

## 环境要求

| 项 | 要求 |
|---|---|
| 系统 | macOS（Apple Silicon / Intel 均可） |
| WorkBuddy | **5.13.2** 实测（类名随版本变化，其他版本未逐一验证） |
| Node.js | **≥ 22**（脚本用到内建 `WebSocket`）；未装时 `install.sh` 会自动找 WorkBuddy 自带的 Node |
| 调试端口 | WorkBuddy 需带 `WORKBUDDY_REMOTE_DEBUGGING_PORT=9222` 启动（`install.sh` 会自动配置） |

## ⚠️ 风险（安装前请读）

1. **需要开调试端口**：注入靠 Chrome DevTools Protocol，WorkBuddy 必须以
   `WORKBUDDY_REMOTE_DEBUGGING_PORT=9222` 启动。**端口开着期间，本机任何程序
   都能连上并控制 WorkBuddy**。不需要皮肤时请运行 `./uninstall.sh`。
2. **可能违反用户协议**：本项目通过调试端口向客户端注入样式与脚本。
   是否允许由你自行判断，风险自担。
3. **随版本失效**：样式依赖 WorkBuddy 的 DOM 结构与类名，客户端更新后可能
   局部失灵。当前验证版本：**WorkBuddy 5.13.2 (macOS)**。
4. **不含任何破解**：积分只做只读展示，不碰充值、订阅、额度接口；数据全部留在本机，没有任何上传。

## 安装

```bash
git clone https://github.com/zkb-1271/workbuddy-skin-cc.git
cd workbuddy-skin-cc
chmod +x install.sh uninstall.sh tools/*.sh "修复皮肤.command" "安装开机自启.command"
./install.sh
```

> **请在系统自带的「终端」App 里运行 `./install.sh`（或不重启 WorkBuddy 的 `安装开机自启.command` 双击运行）。**
> VS Code / 各类 IDE 的内置终端通常带沙箱，`launchctl` 会被拒绝，导致 LaunchAgent 挂不上。
> 安装 CC 自启时会自动停用并移走 dsh 皮肤的 LaunchAgent（备份在 `~/.wbcc-skin/retired-com.dsh-skin.agent.plist`），保证登录只拉起 CC。

如果 WorkBuddy 当前没带调试端口运行，脚本会提示你二选一：

```bash
# a) 手动 Cmd+Q 退出 WorkBuddy，再点图标重新打开
# b) 让脚本帮你重启（当前会话会中断，历史记录不丢）
./install.sh --relaunch
```

### 只想临时预览、不装后台自启？

如果你已经手动开过 9222 调试端口，也可以直接跑（重启 WorkBuddy 后自然回到原生）：

```bash
./tools/apply.sh cc
```

## 日常使用与切换

所有命令都在本目录运行：

| 命令 | 作用 |
|---|---|
| `./tools/apply.sh cc` | 注入 CC 皮肤（dsh 自动让位，不杀任何进程、不删 dsh 文件） |
| `./tools/use-dsh.sh` | 一键切回 [dsh 皮肤](https://github.com/zkb-1271/workbuddy-skin-dsh)（需 dsh 目录在同级或 `$HOME/Projects` 下，或用 `DSH_PROJ=/path/to/workbuddy-skin-dsh` 指定） |
| `./tools/apply.sh native` | 切到纯原生（CC 和 dsh 都不显示） |
| `./tools/restore.sh` | 彻底移除 CC 的样式 / DOM / 监听（不动 dsh） |
| `bash tools/diagnose.sh` | 只读自检：端口、窗口、两套皮肤状态 |

装好后默认开机自启、随 WorkBuddy 重启自动注入；你主动切成原生或 dsh 时，守护进程不会把 CC 抢回来。

### 皮肤内的快捷键与交互

| 操作 | 作用 |
|---|---|
| `⌘⇧,`（Ctrl+Shift+,） | 打开 / 关闭 CC 自建设置页（侧栏收起也能用） |
| 侧栏底部积分条「设置」 | 打开 CC 自建设置页 |
| 点积分条上的数字 | 静默刷新总积分 / 今日消耗 |
| 拖正文右缘细手柄 / 双击手柄 | 调正文宽度 / 恢复默认 800px |
| `⌘,` | WorkBuddy 原生设置（完整系统设置都在这里） |

自建设置页里常用的开关：**外观**（皮肤三向切换 CC / dsh / 原生、回复正文衬线开关、侧栏积分条开关、正文宽度、侧栏入口增删）、
**对话流**（文件变更默认展开详情）、**通用**（提示音、锁屏运行等本地开关）、**套餐与积分**（总积分 / 今日消耗卡片与明细）。

## 与 dsh 皮肤共存吗？

两套皮肤可以同时放在本机，但**同一时刻只激活一套**：

- CC 用独立的 `<html data-wbcc>` 属性与 `--wbcc-*` 令牌，dsh 用 `data-wbskin="dsh"`，互不污染。
- `./tools/apply.sh cc` 会让 dsh「让位」（写 `wbds.skin.mode='native'`、停 dsh 模块、摘 dsh 样式），
  **不会卸载或删除 dsh 的任何文件**；dsh 守护进程收到 native 标记后也不会抢回界面。
- 想换回 dsh，运行 `./tools/use-dsh.sh` 即可一键切回。

## 卸载

```bash
./uninstall.sh
```

会停掉并卸载 CC 的 LaunchAgent（`com.wbcc-skin.agent`）、移除注入的样式与脚本，让界面回到原生。
保留共享的 9222 调试端口环境变量，避免影响同机的 dsh 皮肤。如果你确认不再使用任何依赖调试端口的皮肤，
可手动执行 `launchctl unsetenv WORKBUDDY_REMOTE_DEBUGGING_PORT`，再 Cmd+Q 退出并重开 WorkBuddy。

## 工作原理

```
LaunchAgent（com.wbcc-skin.agent，登录自启 + 轮询守护）
   └─ 探测 9222 端口 → 发现新窗口就自动注入
        └─ tools/apply.sh cc
             ├─ skin/_assets.css + skin/main.css  → 合并注入到 <style id="wb-cc-skin">（全部挂在 :root[data-wbcc] 下）
             ├─ skin/*.js                         → mode / credits / resize / hide / status / settings 模块
             └─ tools/iframe-css.mjs              → 给文档预览 OOPIF iframe 单独注入 _iframe.css
```

所有样式都挂在 `data-wbcc` 属性下，**摘掉这个属性就是原生界面**，所以「切回原生」不留视觉残留。

## 常见问题

**皮肤没出现？**
```bash
bash tools/diagnose.sh     # 检查端口、窗口、注入状态
tail -20 ~/.wbcc-skin/logs/daemon.log
```
也可以双击目录里的 `修复皮肤.command`（会带调试端口重启 WorkBuddy）。

**设置页打不开 / 找不到入口？**
按 **⌘⇧,**（侧栏收起时也能用），或点侧栏左下角积分条右侧的「设置」。`⌘,` 仍然是原生完整设置。

**某个弹窗 / 菜单还没适配？**
欢迎直接开 [issue](https://github.com/zkb-1271/workbuddy-skin-cc/issues/new/choose)，附上弹窗截图和 `bash tools/diagnose.sh` 输出。

**WorkBuddy 更新后样式乱了？**
通常是客户端类名结构变了。先跑 `./tools/restore.sh` 回到原生，再开 issue 反馈版本号。

**能不能不开调试端口？**
不行。运行时注入必须走 CDP，这是本方案的根本限制。

**收集数据吗？**
不。所有读取与计算都在本机完成，积分通过客户端自身登录态只读获取，**没有任何网络上传**。

## 目录

```
skin/       注入的样式与页面脚本（main.css、_assets.css、_iframe.css、settings.js、hide.js 等）
            assets/icons/ 手绘小图标，assets/home/ 首页插图
tools/      CDP 客户端、apply/restore/use-dsh/diagnose、LaunchAgent 守护脚本
docs/       README 展示截图
install.sh / uninstall.sh / 修复皮肤.command
```

> 作者本地开发资料（`AGENTS.md`、审计脚本、设计规格草稿等）放在 `.internal/` 下，不入公开仓库。

## License

MIT。见 [LICENSE](LICENSE)。

首页手绘插图视觉参考自 `linyushuo0818/paper-and-ink-workspace`（MIT），在此致谢。

---

### English (short)

**A Paper & Ink UI overhaul for WorkBuddy, inspired by Claude Code's warm editorial palette.**

Unofficial macOS skin that turns WorkBuddy's cold grey UI into warm paper & dark ink:
cream surfaces (`#F7F1E5`), warm cards (`#FFFDF8`), terracotta accents (`#AD4929`), serif headings and
prose with mono tool-call lines, hand-drawn spot illustrations, unified warm-colored popups/toasts/menus,
a sidebar credits bar, an instant custom settings page (`⌘⇧,`), and matching Midnight dark theme.

CSS/JS is injected at runtime via the Chrome DevTools Protocol — no official files (`app.asar`) are modified.
Enable the debug port, run `./install.sh` in Terminal.app, and use `./tools/use-dsh.sh` or `./uninstall.sh`
to switch back. Requires macOS, WorkBuddy 5.13.2 (tested), and Node.js ≥ 22. Use at your own risk:
while the debug port is open, any local process can control WorkBuddy, and injecting into a closed-source
client may violate its terms of service.
