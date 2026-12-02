<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/hero-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/hero-zh-light.svg" />
    <img alt="craft-preflight：交付前字体商用合规与设计师级视觉质检 Agent Skill" src="./assets/hero-zh-light.svg" width="100%" />
  </picture>
</p>

# craft-preflight

[English](./README.md) | 简体中文

**两套自带零依赖体检脚本的交付前质检 Skill：上线前把字体商用雷区和 AI 粗糙视觉一次排干净。**

用 AI 写前端和产品交付，页面“出得很快”，但上线前最容易栽在两类坑里：
1. **字体商用侵权暗雷**（`preflight-fonts`）：代码里随手写进 `PingFang SC`、`Microsoft YaHei`、`SF Pro`、`Proxima Nova` 或来历不明的本地字库文件，商业发布埋下律师函隐患；
2. **设计师一眼出戏的 AI 粗糙味**（`preflight-visual`）：用 Emoji 冒充 UI 图标、发灰显脏的低对比度文字、点不到的超小热区、缺 `alt`、散落硬编码色值字号、深浅色漏适配，以及交稿前没看全画布导致的对齐与截断事故。

`craft-preflight` 把**设计师级质检规范 Skill** 和 **零依赖 Node.js 静态体检脚本**（`Node >= 18.13`）打包在一起：先跑真实代码扫描，再做实看真渲染的全画布验收闭环。开箱兼容 **Claude Code**、**Codex CLI**、**Google Antigravity**、**DeepSeek Harness**、**Cursor** 及所有支持标准 `SKILL.md` 的 AI 编程助手——零常驻注入、零后台进程、零外部依赖。

*（姊妹仓库：[`coding-to-craft`](https://github.com/jevonhou/coding-to-craft) 专注体验动效与架构降熵；`craft-preflight` 专注交付前字体商用底线与视觉质感终检。）*

---

## 快速开始（10 秒装好，不用敲任何命令）

把下面这句话直接发给你的 AI 编程助手（**Antigravity / Codex / Claude Code / DeepSeek Harness / Cursor 等**均可）：

```text
请帮我安装 https://github.com/jevonhou/craft-preflight 里的两个 Skill（preflight-fonts 和 preflight-visual）：克隆到本地合适目录，按你自己的工具规范软链到全局 skills 目录，最后运行一次 npm test 确认自带的体检脚本正常工作。
```

### 装完怎么用？（不用记术语，像平时吐槽一样说人话就行）

- **查字体能不能商用**：*“帮我查一下这个项目里用到的字体能不能免费商用，有侵权风险的直接帮我换成同气质开源字体。”*
- **去 AI 模板味、排视觉雷**：*“这个界面看着还是有点粗糙发灰，把 Emoji 图标全换成正式 SVG，顺手查下对比度、按钮热区和深色模式漏适配的地方。”*
- **上线前全画布总检**：*“准备上线交付了，帮我按桌面端、移动端和深浅色把字体版权和全画布视觉彻底过一遍。”*

<details>
<summary>进阶用户：手动命令行安装（macOS / Linux Bash；Windows 请将 <code>skills/*</code> 复制到对应工具的 skills 目录）</summary>

```bash
git clone https://github.com/jevonhou/craft-preflight.git
cd craft-preflight
npm test

# 推荐：跨 Agent 项目级安装（Antigravity、Codex CLI、DeepSeek Harness、Cursor 均原生识别）
mkdir -p /path/to/your-repo/.agents/skills
cp -R skills/preflight-fonts skills/preflight-visual /path/to/your-repo/.agents/skills/

# 全局安装：Google Antigravity（官方路径 ~/.gemini/config/skills）
mkdir -p ~/.gemini/config/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.gemini/config/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.gemini/config/skills/preflight-visual

# 全局安装：Codex CLI / DeepSeek Harness（~/.agents/skills）
mkdir -p ~/.agents/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.agents/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.agents/skills/preflight-visual

# 其他各工具独立全局目录（按需选用）
mkdir -p ~/.codex/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.codex/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.codex/skills/preflight-visual

mkdir -p ~/.claude/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.claude/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.claude/skills/preflight-visual

mkdir -p ~/.dsh/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.dsh/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.dsh/skills/preflight-visual
```

</details>

---

## 包含内容

| Skill | 解决什么问题 | 内置零依赖体检脚本 | 平时怎么说就能触发 |
| :--- | :--- | :--- | :--- |
| **[`preflight-fonts`](./skills/preflight-fonts/SKILL.md)** | 4 级字体商用合规核查、OFL/Apache 白名单与同气质安全平替 | [`scan-fonts.mjs`](./skills/preflight-fonts/scripts/scan-fonts.mjs) | “字体能商用吗”、“有没有侵权风险”、“把微软雅黑/苹方换掉”、“字体版权体检” |
| **[`preflight-visual`](./skills/preflight-visual/SKILL.md)** | 按页面用途分尺的 7 维视觉质检、WCAG 对比度、去 AI 味量化标尺与 4 步实看裁决（`PASS / FIX REQUIRED / BLOCK`） | [`scan-visual.mjs`](./skills/preflight-visual/scripts/scan-visual.mjs) | “看着很粗糙”、“有 AI 味”、“文字发灰”、“别用 Emoji 当图标”、“交稿前视觉自检” |

### 4 级字体商用白名单边界（`font-whitelist.json`）

1. **Tier 1 · 免费可商用白名单（放行）**：仅收明确采用 **OFL-1.1 / Apache-2.0 / MIT / UFL-1.0** 开放许可的主流中西文字族（`Inter`、`Plus Jakarta Sans`、`Geist`、`JetBrains Mono`、`Noto Sans SC`、思源黑体/宋体、霞鹜文楷、得意黑等）。
2. **Tier 2 · 版本/条款核验名单（标黄 `medium`）**：大厂专属免费商用协议或独立平台 EULA（阿里巴巴普惠体、HarmonyOS Sans、MiSans、OPPO Sans、`LXGW Neo XiHei` [IPA Font License 1.0]、Fontshare 系列、Adobe Typekit 订阅源），以及仅在浏览器 CSS 主位引用的专有系统字（`PingFang SC`、`Microsoft YaHei`、`SF Pro`、`Helvetica Neue`），提醒核对具体版本、二次分发或非系统导出边界。
3. **Tier 3 · 高危/付费受限名单（标红 `high`）**：知名商业付费字库（`Proxima Nova`、`Gotham`、`Avenir`、`DIN`、`Circular`、方正/汉仪/造字工房/华康/文鼎/字魂等），以及被打包进 `@font-face` 或作为本地字库二进制分发的专有系统字。
4. **Tier 4 · CSS 通用族关键字（自动豁免）**：`system-ui`、`sans-serif`、`serif`、`monospace`、`ui-sans-serif`、`ui-monospace` 等；专有系统字若仅排在开源字后的 Web 末尾回退位，自动降为低噪音 `system-fallback-notice` 提示而不误报高危。

> **免责声明**：内置白名单基于各字体官方公开许可整理，仅作工程交付前移拦截与风险提示，**不构成正式法律意见**；正式商业发布前请务必核对所打包版本的官方 `LICENSE` 原件。

---

## 体检脚本独立运行

两个扫描器无需 `npm install`，可以直接在本地终端或 CI 门禁中独立运行：

```bash
# 字体商用合规体检（加 --strict 可在存在 high 级风险时返回退出码 1，适合 CI 卡点）
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app --json --strict

# 正式发布前务必单独扫一次实际构建交付目录（或加 --include-build 一并扫描）
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app/dist --strict
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app --include-build --strict

# 设计师级视觉卫生静态体检
node skills/preflight-visual/scripts/scan-visual.mjs /path/to/your-app
node skills/preflight-visual/scripts/scan-visual.mjs /path/to/your-app --json --strict
```

### 检测项一览

**`scan-fonts.mjs`**
- `font-restricted-or-paid`（`high`）：已知付费商字、商业字库前缀，或被 `@font-face`（含 `src` 字体文件名）嵌入、本地打包及原生 App 引用的专有系统字
- `font-unverified-local-binary`（`high`）：仓库内自带 `.ttf` / `.otf` / `.woff` / `.woff2` / `.ttc` 但不在白名单且缺少同目录 `OFL.txt` / 字体 `LICENSE`
- `font-version-verify`（`medium`）：非标准 OFL 的大厂免费商用字或版本敏感字体，以及缺少同目录 `OFL.txt` 授权声明的白名单本地字体文件
- `font-unknown`（`medium`）：白名单未收录的未知字体，默认拦截提醒核验
- `font-external-cdn-risk`（`medium`）：订阅制字库（Typekit）或非官方外部字体链接
- `system-font-web-notice`（`medium`）/ `system-fallback-notice`（`low`）：仅在浏览器 CSS 字栈中引用的专有系统字（首位引用 vs 末尾回退，无文件打包；提醒跨端漂移且禁止打包分发）

**`scan-visual.mjs`**
- `low-contrast-text`（`high` / `medium`）：内置零依赖 WCAG 2.1 对比度计算（支持 CSS 与 Tailwind 预设色板配对），并预警发灰弱对比正文色
- `img-missing-alt`（`high`）：`<img>` 缺少 `alt` 属性
- `emoji-as-ui-icon`（`medium`）：按钮、链接、标题、标签、导航等 UI 控件中用 Emoji 充当图标
- `small-hit-target`（`medium`）：交互控件显式声明 `< 32px` 尺寸且无安全热区兜底
- `dark-mode-gap`（`medium`）：已开启暗黑模式的项目中，硬编码 `bg-white` / `text-gray-900` / `border-gray-200` 却漏配 `dark:*`
- `unstyled-status-region`（`low`）：缺少样式属性、样式钩子及匹配 `[role="status"|"alert"]` CSS 规则的非空裸 `<div role="status|alert">` / `<p role="status|alert">`（提示实屏核对布局、对比度与容器裁切）
- `hardcoded-design-tokens`（`low`）：缺乏集中式 CSS 变量时，对散落的硬编码 Hex 色值与任意像素字号做仓库级热点汇总

---

## 仓库结构

```text
craft-preflight/
├── assets/
│   ├── hero-en-light.svg / hero-en-dark.svg
│   ├── hero-zh-light.svg / hero-zh-dark.svg
│   └── social-preview.png
├── skills/
│   ├── preflight-fonts/
│   │   ├── SKILL.md
│   │   ├── references/font-whitelist.json
│   │   ├── references/safe-alternatives.md
│   │   └── scripts/scan-fonts.mjs
│   └── preflight-visual/
│       ├── SKILL.md
│       ├── references/design-craft-playbook.md
│       ├── references/canvas-qa-matrix.md
│       └── scripts/scan-visual.mjs
├── tests/scanners.test.mjs
├── package.json
└── LICENSE
```

## 开源协议

[MIT](./LICENSE)
