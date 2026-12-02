<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/hero-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/hero-en-light.svg" />
    <img alt="craft-preflight: Pre-ship font license and visual QA agent skills with zero-dependency scanners" src="./assets/hero-en-light.svg" width="100%" />
  </picture>
</p>

# craft-preflight

English | [简体中文](./README.zh-CN.md)

**Two zero-dependency pre-ship QA skills with static scanners: catch commercial font licensing risks and AI-generated UI slop before you ship.**

AI coding tools build screens fast — and reliably trip over two last-mile release hazards:
1. **Commercial font licensing traps** (`preflight-fonts`): silently dropping `PingFang SC`, `Microsoft YaHei`, `SF Pro`, `Proxima Nova`, or unverified font binaries into production deliveries
2. **Rough visual hygiene** (`preflight-visual`): Emoji masquerading as UI icons, washed-out low-contrast gray copy, tiny hit targets, missing `alt` tags, hardcoded color/type sprawl, dark-mode gaps, and uninspected alignment/truncation

`craft-preflight` pairs **designer-grade pre-ship skills** with **zero-dependency Node.js static scanners** (`Node >= 18.13`) so your coding agent audits real code first, then verifies the live canvas. Works out of the box with **Claude Code**, **Codex CLI**, **Google Antigravity**, **DeepSeek Harness**, **Cursor**, and any agent supporting standard `SKILL.md` — with zero always-on context injection, zero background daemons, and zero external dependencies.

*(Companion repo to [`coding-to-craft`](https://github.com/jevonhou/coding-to-craft): `coding-to-craft` elevates UX/motion & architecture; `craft-preflight` guards pre-ship font legality & visual craft.)*

---

## Quick Start (10 Seconds, No Commands Needed)

Copy this sentence and send it to your AI coding assistant (**Antigravity / Codex / Claude Code / DeepSeek Harness / Cursor, etc.**):

```text
Please install the two skills (preflight-fonts and preflight-visual) from https://github.com/jevonhou/craft-preflight: clone the repo to a clean local directory, link both skills into your global skills directory, and run `npm test` to verify the bundled scanners work.
```

### How to Use After Installing (Just Talk Naturally)

No commands or terminology needed — speak naturally and the right skill triggers automatically:

- **Commercial font check**: *"Are all fonts in this project safe for commercial release? Swap out any risky or paid ones."*
- **Visual hygiene cleanup**: *"This UI still looks rough and AI-generated — fix the washed-out gray text, replace the Emoji icons with SVGs, and check dark mode."*
- **Full pre-ship visual QA**: *"We're about to ship — run a full font-license and visual preflight across desktop, mobile, and light/dark themes."*

<details>
<summary>Manual CLI installation (macOS / Linux Bash; on Windows copy <code>skills/*</code> into your agent's skills directory)</summary>

```bash
git clone https://github.com/jevonhou/craft-preflight.git
cd craft-preflight
npm test

# Recommended: Cross-agent project-level install (recognized by Antigravity, Codex CLI, DeepSeek Harness, Cursor)
mkdir -p /path/to/your-repo/.agents/skills
cp -R skills/preflight-fonts skills/preflight-visual /path/to/your-repo/.agents/skills/

# Global install: Google Antigravity (~/.gemini/config/skills)
mkdir -p ~/.gemini/config/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.gemini/config/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.gemini/config/skills/preflight-visual

# Global install: Codex CLI / DeepSeek Harness (~/.agents/skills)
mkdir -p ~/.agents/skills
ln -s "$(pwd)/skills/preflight-fonts" ~/.agents/skills/preflight-fonts
ln -s "$(pwd)/skills/preflight-visual" ~/.agents/skills/preflight-visual

# Other tool-specific global paths (if you prefer per-tool directories)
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

## What's Inside

| Skill | Focus | Bundled Zero-Dep Scanner | Everyday Triggers |
| :--- | :--- | :--- | :--- |
| **[`preflight-fonts`](./skills/preflight-fonts/SKILL.md)** | 4-tier commercial font compliance, open-license whitelist, and same-voice OFL replacements | [`scan-fonts.mjs`](./skills/preflight-fonts/scripts/scan-fonts.mjs) | *"are our fonts safe to ship?"*, *"font license audit"*, *"字体能商用吗"*, *"把微软雅黑换掉"* |
| **[`preflight-visual`](./skills/preflight-visual/SKILL.md)** | Surface-aware 7-axis visual QA, WCAG contrast, anti-AI-slop calipers, and bounded 4-step live verification (`PASS / FIX REQUIRED / BLOCK`) | [`scan-visual.mjs`](./skills/preflight-visual/scripts/scan-visual.mjs) | *"looks AI-generated"*, *"washed-out text"*, *"别用 Emoji 当图标"*, *"交稿前视觉自检"* |

### Four-Tier Font License Model (`font-whitelist.json`)

1. **Tier 1 · Safe Commercial (`OFL-1.1` / `Apache-2.0` / `MIT` / `UFL-1.0`)**: Approved mainstream Latin & CJK open typefaces (`Inter`, `Plus Jakarta Sans`, `Geist`, `JetBrains Mono`, `Noto Sans SC`, `Source Han Sans/Serif`, `LXGW WenKai`, `Smiley Sans`, etc.).
2. **Tier 2 · Verify Version / Vendor EULA (`medium`)**: Conditionally free vendor fonts with custom non-OFL licenses (`Alibaba PuHuiTi`, `HarmonyOS Sans`, `MiSans`, `OPPO Sans`, `LXGW Neo XiHei` [IPA Font License 1.0], Fontshare families, Typekit subscriptions) plus proprietary OS fonts (`PingFang SC`, `Microsoft YaHei`, `SF Pro`, `Helvetica Neue`) referenced in browser-only primary CSS stacks — flagged `medium` so version, redistribution, or non-OS export scope is explicitly verified.
3. **Tier 3 · Restricted / Paid (`high`)**: Paid commercial foundries (`Proxima Nova`, `Gotham`, `Avenir`, `DIN`, `Circular`, `方正*`, `汉仪*`, etc.) plus proprietary OS fonts when embedded via `@font-face` or bundled as local font binaries.
4. **Tier 4 · CSS Generic Keywords**: `system-ui`, `sans-serif`, `serif`, `monospace`, `ui-sans-serif`, `ui-monospace` — automatically exempted. Trailing OS fallbacks after an open font downgrade to a low-noise `system-fallback-notice`.

> **Disclaimer**: The built-in whitelist is an engineering preflight guard compiled from public official licenses and is **not formal legal advice**. Always verify the upstream `LICENSE` file for the exact font version before commercial release.

---

## Standalone Scanner CLI Usage

Both scanners run directly in your terminal or CI with zero `npm install`:

```bash
# Audit commercial font licensing (add --strict to exit 1 on high-severity risks)
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app --json --strict

# Before release, also scan your built artifact directory directly (or pass --include-build)
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app/dist --strict
node skills/preflight-fonts/scripts/scan-fonts.mjs /path/to/your-app --include-build --strict

# Scan UI markup & styles for visual hygiene issues
node skills/preflight-visual/scripts/scan-visual.mjs /path/to/your-app
node skills/preflight-visual/scripts/scan-visual.mjs /path/to/your-app --json --strict
```

### Checks Covered

**`scan-fonts.mjs`**
- `font-restricted-or-paid` (`high`) — Paid commercial fonts, foundry prefixes, or proprietary OS fonts embedded via `@font-face` (including `src` binary filenames) or bundled in web/native apps
- `font-unverified-local-binary` (`high`) — Local `.ttf` / `.otf` / `.woff` / `.woff2` / `.ttc` binaries missing whitelist match and same-directory `OFL.txt` / font `LICENSE`
- `font-version-verify` (`medium`) — Conditionally free / vendor-EULA fonts, or whitelisted local binaries missing a companion `OFL.txt`
- `font-unknown` (`medium`) — Unrecognized font names held for manual verification
- `font-external-cdn-risk` (`medium`) — Subscription or third-party external font URLs outside official Google Fonts
- `system-font-web-notice` (`medium`) / `system-fallback-notice` (`low`) — Proprietary OS fonts referenced in browser-only CSS stacks (primary vs trailing fallback), without binary bundling

**`scan-visual.mjs`**
- `low-contrast-text` (`high` / `medium`) — Built-in WCAG 2.1 contrast calculation on CSS + Tailwind foreground/background pairs, plus washed-out gray text warnings
- `img-missing-alt` (`high`) — `<img>` tags missing `alt` attributes
- `emoji-as-ui-icon` (`medium`) — Raw Emoji used inside interactive/UI chrome (`<button>`, `<a>`, headings, tabs, badges)
- `small-hit-target` (`medium`) — Interactive controls with explicit dimensions `< 32px` without safe padding/minimum target size
- `dark-mode-gap` (`medium`) — Hardcoded light utilities (`bg-white`, `text-gray-900`, `border-gray-200`) missing `dark:*` overrides in dark-mode repos
- `unstyled-status-region` (`low`) — Bare non-empty `<div role="status|alert">` / `<p role="status|alert">` without styling attributes, style hooks, or matching `[role="..."]` CSS rules (lead to inspect layout, contrast, and container clipping live)
- `hardcoded-design-tokens` (`low`) — Repository-level hotspot summary when raw hex colors or arbitrary pixel font sizes sprawl without centralized tokens

---

## Repository Structure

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

## License

[MIT](./LICENSE)
