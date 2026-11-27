# Designer-Grade Visual Craft Playbook

Reference calipers and concrete Before → After remedies for `preflight-visual`. Load on demand during full-canvas QA or structural visual cleanup.

> **Strict Precedence Rule**: Always defer to the project's existing `DESIGN.md`, design system, and theme tokens. If a project explicitly specifies sharp `0px` brutalist corners, high-contrast solid borders, warm paper tones, or a playful emoji aesthetic, **follow the project's contract** and audit for consistency within it. Use the numerical baselines below only where the project leaves values unspecified — only universal physical/accessibility floors (WCAG contrast, hit targets, `alt`, no clipping/overflow) apply unconditionally.

---

## 1. Ten AI-Slop Anti-Patterns (Spot & Replace)

| # | AI-Slop Tell | Concrete Fix (Preserve Brand Identity) |
| :--- | :--- | :--- |
| 1 | **Card-in-card nesting & 1px line grids** (boxing every label inside bordered cards separated by harsh `#ccc` rules) | Remove inner wrapper boxes; separate groups via whitespace (`16–24px`) and subtle surface shifts (`2–4%` lightness delta) or ultra-light borders (`6–12%` alpha), unless a bordered grid is part of the explicit `DESIGN.md`. |
| 2 | **Competing primary buttons** (2–4 filled accent buttons in one viewport fighting for attention) | Keep **one** filled primary CTA per view/dialog; demote sibling actions to tonal/outline secondary or ghost tertiary styles. |
| 3 | **Badges & toasts disguised as buttons** (same radius, fill, and shadow as clickable triggers) | Give non-interactive status pills subtler low-contrast tinted surfaces, smaller height/padding, and no button elevation or pointer cursor. |
| 4 | **Raw Emoji as UI chrome** (`🚀 Deploy`, `⚙️ Settings`, `✨ Pro` in nav, buttons, and tabs) | Swap functional UI chrome to a single SVG icon library (e.g., Lucide, Tabler, Heroicons) with consistent stroke width (`1.5px` or `1.75px`). *(Exempt user content, emoji reaction/picker controls, and briefs explicitly requesting emoji.)* |
| 5 | **Cramped icons flush to container edges** (24px icon crammed inside a 24–28px square) | Keep icon glyph at `45%–55%` of its container box (e.g., `16–18px` icon in a `32–36px` button; `20px` icon in a `40–44px` container). |
| 6 | **Flat typography & suffocated CJK paragraphs** (headings barely bigger than body; `line-height: 1.2` on Chinese body copy) | Establish clear weight + size + color separation across 4 tiers without altering root `html` rem bases unexpectedly; set `line-height: 1.5–1.6` for Latin and `1.65–1.75` for CJK body copy; tighten display tracking slightly (`-0.02em` to `-0.03em`). |
| 7 | **Jumping numbers & misaligned data columns** (KPI counters and tables using proportional digits, left-aligned numbers) | Apply `font-variant-numeric: tabular-nums` specifically on numeric tables, KPIs, prices, and timers (not body prose); right-align numeric columns and headers, and keep units consistent. |
| 8 | **Mechanical dark mode** (pure `#000` background + pure `#fff` text, harsh neon accents, or white-box PNG halos) | Step dark surfaces across 3 neutral elevation tiers (`+3–5%` lightness per step from canvas → card → popover) using the project's hue family; soften glaring pure-white ink slightly, desaturate bright accents if vibrating, and replace white-backed rasters with transparent/theme-aware assets. |
| 9 | **Broken edge states** (blank screen on empty list, `"Error"` toast with no recovery, layout-shifting spinners) | Provide actionable empty states (clear reason + primary next step), preserve button width during loading, and use stable skeleton placeholders for async blocks. |
| 10 | **Overflowing real-world strings** (long CJK/English titles, URLs, or high counts breaking card widths or colliding with icons) | Add `min-w-0` on flex children, apply deliberate `truncate` / `line-clamp-2` + `break-words` where needed, and verify `375px` width with zero horizontal page scroll. |

---

## 2. Fallback Numerical Calipers (When Unspecified by `DESIGN.md`)

### Spacing & Containment Law
- **Grid unit**: Stick to `4px` / `8px` multiples (`4, 8, 12, 16, 20, 24, 32, 48, 64`). Eliminate drift like `13px`, `19px`, `22px`.
- **Inner-tight, outer-loose rule**: `gap_inner < padding_container <= gap_outer`
  Example: `8px` between label and value inside a card, `16–20px` card padding, `24px` between sibling cards, `48–64px` between major sections.
- **Concentric nested radii** *(when using rounded surfaces)*: `R_outer ≈ R_inner + padding`
  Example: an `8px`-radius button inside a `12px`-padded container pairs cleanly with a `16–20px` outer card radius (skip if the project uses intentional `0px` sharp geometry).

### Typography & Bilingual Rhythm
| Role | Typical Size | Weight | Line Height | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Display / Hero** | `32–56px` | `600–700` | `1.1–1.2` | Slight negative tracking (`-0.02em`) |
| **Section Heading** | `20–28px` | `600` | `1.25–1.35` | Distinct step above body |
| **Body Copy** | `14–16px` | `400` | `1.5–1.6` (EN) / `1.65–1.75` (ZH) | Optimal measure `55–75ch` (EN) / `30–42` chars (ZH) |
| **Caption / Meta** | `12–13px` | `400–500` | `1.4–1.5` | Must still pass WCAG AA `>= 4.5:1` contrast |

### Surface Elevation & Contrast
- **WCAG AA floor (universal)**: Normal text `< 24px` (or `< 18.66px` bold `>= 700`) requires **`>= 4.5:1`**; large text and meaningful UI boundaries/icons require **`>= 3.0:1`**.
- **Color ratio discipline (60 / 30 / 10)**: ~60% calm neutral canvas, ~30% secondary surfaces & ink, ~10% brand/semantic accent reserved for primary action and live status.
- **Relative Light vs Dark surface stepping** *(preserve the project's own neutral hue — warm, cool, or pure)*:
  - Light: Slightly tinted/off-white canvas → pure/lighter elevated cards (`2–4%` lightness contrast) + soft hairline borders (`8–14%` ink alpha)
  - Dark: Deep neutral canvas → elevated card (`+3–5%` lightness) → popover/modal (`+3–5%` lightness) + soft hairline borders (`10–16%` light alpha)

### Interactive Controls & 6-State Parity
- **Hit targets**: Desktop interactive controls `>= 32–36px` tall; mobile/touch targets `>= 44×44px` (use padding or invisible hit-area expansion when icon glyphs are small).
- **Mandatory states on interactive elements**:
  1. `default` — clear visual affordance distinct from static labels
  2. `hover` — subtle tonal shift or crisp elevation change (never layout-shifting border thickness changes)
  3. `focus-visible` — high-contrast keyboard focus ring (`>= 2px`, clear offset)
  4. `active` — crisp tactile press feedback
  5. `disabled` — visibly reduced contrast + non-interactive cursor (never indistinguishable from enabled muted buttons)
  6. `loading` — preserve button/container dimensions while indicating progress
