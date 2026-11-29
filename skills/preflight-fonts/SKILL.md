---
name: preflight-fonts
description: >-
  Audit commercial font licensing compliance across web, desktop, mobile, and
  design-delivery codebases before release. Runs a zero-dependency scanner over
  font-family stacks, @font-face declarations, Google Fonts / CDN links,
  Tailwind configs, and bundled font binaries against a curated OFL / Apache /
  MIT whitelist, flagging paid, proprietary, version-sensitive, or unknown
  typefaces and recommending safe open alternatives. Triggers on explicit checks
  ("font license audit", "commercial font check", "字体商用检查", "字体版权体检",
  "检查字体合规") OR everyday questions ("这个项目的字体能商用吗", "有没有字体侵权风险",
  "换套免费可商用字体", "帮我把微软雅黑/苹方换掉", "are our fonts safe for commercial use").
---

# Preflight Fonts (`preflight-fonts`)

Catch commercial font licensing risks **before** shipping web apps, native bundles, decks, posters, or videos — grounded in objective static scanning rather than memory.

> **Scope & Legal Boundary**: The bundled whitelist in [font-whitelist.json](./references/font-whitelist.json) is an engineering preflight guard compiled from public upstream licenses. It is **not formal legal advice** — before final commercial release, always confirm the upstream `LICENSE` file for the exact font version you ship.

---

## 1. Objective Static Pre-Scan (Run First)

Never guess which fonts a codebase references. Run the bundled zero-dependency scanner first:

```bash
# Scan source tree
node <this-skill-dir>/scripts/scan-fonts.mjs <target-path>

# Before release, ALSO scan the actual built delivery directory (nested dist/build/out dirs are skipped by default)
node <this-skill-dir>/scripts/scan-fonts.mjs <target-path>/dist
# Or scan source + build outputs in one pass:
node <this-skill-dir>/scripts/scan-fonts.mjs <target-path> --include-build
```

Use `--strict` in CI/release checks to exit non-zero on any `high` severity finding or truncated scan, or `--json` for machine processing. Treat `whitelistMatchedFonts` as a static name/license match — never as formal legal approval without verifying the real font binary metadata and upstream `LICENSE`.

Inspect every signal reported:
- `font-restricted-or-paid` (`high`): Known paid commercial font, foundry prefix (`方正*`, `汉仪*`, etc.), or a proprietary OS font (`PingFang SC`, `Microsoft YaHei`, `SF Pro`, `Helvetica Neue`) embedded via `@font-face` (including `src: url(...)` filename inspection), bundled locally, or referenced in native app font bundles (`.ttf`/`.otf`/`.woff`/`.woff2`/`.ttc`, Swift/Android/Flutter).
- `font-unverified-local-binary` (`high`): Local `.ttf` / `.otf` / `.woff` / `.woff2` / `.ttc` files in the repository without a whitelisted name or same-directory font license (`OFL.txt` / font `LICENSE`).
- `font-version-verify` (`medium`): Conditionally free or vendor-EULA fonts (`Alibaba PuHuiTi`, `HarmonyOS Sans`, `MiSans`, `OPPO Sans`, `TsangerYuYangT`, Founder Free 4, Fontshare families), OR whitelisted local font binaries missing a same-directory `OFL.txt` / font `LICENSE` notice.
- `font-unknown` (`medium`): Unrecognized font name — **default to hold, never assume free**.
- `font-external-cdn-risk` (`medium`): Subscription font CDNs (`use.typekit.net`) or third-party external font URLs outside standard Google Fonts / self-hosted OFL assets.
- `system-font-web-notice` (`medium`): Proprietary OS font (`Arial`, `PingFang SC`, `Microsoft YaHei`, `Helvetica Neue`, etc.) declared as a primary Web CSS font **without** `@font-face` or binary bundling. Browser-only CSS references to visitor OS fonts do not redistribute font binaries, but cause cross-OS rendering drift and must never be bundled or exported into non-OS commercial media without confirming license terms.
- `system-fallback-notice` (`low`): Proprietary OS font appearing **only** as a trailing browser fallback after an approved open font or `system-ui` (no `@font-face` or bundled binary).

---

## 2. Four-Tier Decision Policy

1. **Tier 1 · Safe Commercial (`OFL-1.1` / `Apache-2.0` / `MIT` / `UFL-1.0`)**:
   - Approved for web, app bundling, print, cover, and video delivery (keep upstream `OFL.txt`/`LICENSE` when bundling font binaries).
2. **Tier 2 · Verify EULA / Version**:
   - Do **not** silently pass. Confirm: (a) exact version number, (b) official download origin, (c) whether bundling/redistribution/subsetting is allowed by the vendor's current EULA, and record that verification in the delivery report.
3. **Tier 3 · High-Risk / Paid / Proprietary**:
   - **Block release** unless the user confirms a valid commercial license covering the exact delivery medium (web, app, video, print).
   - Otherwise, replace at the single source of truth using [safe-alternatives.md](./references/safe-alternatives.md).
4. **Tier 4 · CSS Generic Keywords (`system-ui`, `sans-serif`, `serif`, `monospace`, `ui-sans-serif`, `ui-monospace`)**:
   - Safe built-in CSS generics. Never treat them as infringing font assets.

---

## 3. Remediation Workflow

1. **Report First Unless Replacement Is Authorized**:
   - If the user only asked for an audit, or may already hold a commercial license (or is building a private non-commercial prototype), report the risk table and proposed replacements first — do **not** silently swap brand typography without authorization.
2. **Locate the Single Source of Truth**:
   - When authorized to fix, update centralized CSS custom properties (`:root` / `@theme`), Tailwind config, `next/font`, or global `<link>` tags first — then remove scattered ad-hoc `font-family` overrides in components.
3. **Match Typographic Intent & Hosting Reliability**:
   - Pick an open-licensed replacement from [safe-alternatives.md](./references/safe-alternatives.md) that preserves the project's aesthetic tone (Neo-Grotesque, Geometric, Editorial Serif, Technical Mono, or CJK pairing).
   - For mainland China or offline-resilient deployments, prefer self-hosted OFL `.woff2` subsets or `@fontsource/*` packages over direct runtime calls to `fonts.googleapis.com`.
4. **Audit Local Binaries & Deliveries**:
   - Delete unauthorized local `.ttf`/`.otf`/`.woff2` binaries only with user confirmation.
   - When self-hosting OFL fonts, keep the official `OFL.txt` / `LICENSE` alongside the font directory.
   - Reminder: *"Installed on my OS"*, *"downloaded from a free site"*, or *"outlined to curves"* does **not** grant commercial rights.
5. **Re-Scan & Report**:
   - Re-run `scan-fonts.mjs` on both source and the actual build/delivery directory (`dist/` / `build/`) and verify `font-restricted-or-paid` and `font-unverified-local-binary` drop to `0` (or list explicit licensed exceptions).
   - Summarize: whitelist-matched fonts retained, risky fonts replaced (`Before -> After`), any Tier 2 items needing license-file confirmation, and exact files changed. Respect user commit policies — never auto-commit or push.
