---
name: preflight-visual
description: >-
  Designer-grade pre-ship visual hygiene audit and full-canvas QA loop for web,
  product UI, and visual deliverables. Runs a zero-dependency scanner first to
  catch Emoji used as UI icons, WCAG low-contrast washed-out text, undersized
  hit targets, scattered hardcoded colors/font sizes, missing image alt
  attributes, and dark-mode adaptation gaps — then applies a surface-aware
  7-axis design critique and bounded 4-step live inspection to issue a clear
  PASS / FIX REQUIRED / BLOCK verdict. Triggers on explicit QA requests ("visual
  QA", "pre-ship visual check", "design polish", "视觉质检", "交稿前自检",
  "交付前检查") OR everyday visual complaints ("看着很粗糙", "有 AI 模板味",
  "文字发灰看不清", "对比度太低", "排版太挤/对不齐", "别用 Emoji 当图标",
  "按钮太小点不到", "深色模式没适配", "文字截断了", "looks generic / AI slop",
  "washed-out text", "misaligned", "cramped layout").
---

# Preflight Visual (`preflight-visual`)

Eliminate AI-generated UI slop and ship calm, designer-grade interfaces through **objective static scanning + surface-aware visual diagnosis + bounded full-canvas inspection**.

> **Boundaries**: `preflight-visual` owns **visual craft & pre-ship presentation quality** (hierarchy, alignment, spacing rhythm, typography, contrast, iconography, dark/light & responsive visual parity, edge-state completeness). Interaction flow and state-transition motion belong to `craft-ux-motion`; font licensing compliance belongs to `preflight-fonts`; authoring `DESIGN.md` belongs to `design-md-system`.

---

## 1. Authority Precedence, Scope Tiering & Guardrails

**Authority Precedence (strict order — never violate):**
1. **Explicit user instruction** for the current task
2. **Project's existing `DESIGN.md`, design system, or theme tokens** (when present, read them first and audit the UI for drift *against the project's own contract* — never override established palette, radii, typography, or style)
3. **Universal physical / accessibility floors** (WCAG contrast, hit targets, `alt`, no clipping/overflow, crisp non-distorted assets)
4. **Bundled playbook fallback calipers** (only used where the project leaves spacing, rhythm, or surface stepping unspecified)

Match audit depth and write permissions strictly to user intent — never turn an audit request into unauthorized edits or an endless polish loop:

- **Read-Only Audit Mode** (user asks only to inspect, review, or audit — e.g. *"检查设置页视觉"*, *"visual QA"*, *"pre-ship check"* without asking to edit):
  - **Do NOT modify any files** (neither shared tokens nor component styles). Run the static scanner on the requested scope, execute the live inspection pass, and return a prioritized Blocker/Polish report with concrete file:line fix recommendations.
- **Targeted Visual Fix Mode** (user explicitly asks to fix a specific defect like *"把文字发灰修一下"*, *"这里太挤帮我调一下"*, *"把 Emoji 换掉"*):
  - Scope static scanning to the affected feature directory (`<target-subdir>`) rather than the whole monorepo. Inspect rendered output and styles first, fix the reported region **plus directly adjacent sibling controls along the same alignment axis** (staying inside the requested feature boundary unless the user authorizes shared-token edits). Never touch unrelated routes or force a full-app sweep unless asked.
- **Full-Canvas Pre-Ship Polish Mode** (user explicitly asks to polish/fix the whole app or page before shipping):
  - Read `DESIGN.md` / existing tokens first (if present), run the static scanner, unify drifting tokens at the single source of truth, audit across all 7 visual axes, and execute one bounded batched live inspection across Desktop, Mobile (`375–390px`), and Light/Dark themes.

**Five Non-Negotiable Guardrails:**
1. **Verify reality before editing**: Treat visual feedback as evidence, never defend the previous output — yet always inspect actual code and rendered pixels first. If reality differs from the report, state what you observed before modifying code.
2. **Refinement preserves established brand direction**: Never flatten a user-chosen bold, brutalist, editorial, playful, or high-contrast visual identity into bland default minimalism. Fix craft defects **within** the project's visual world; ask before altering brand palette or visual direction.
3. **Never trade substance for hollow emptiness**: Stripping cheap AI chrome (redundant cards, hard divider lines, gradients, Emoji icons) is only half the job — replace it with crisp typographic hierarchy, aligned rails, subtle surface elevation, and well-proportioned content so the layout never feels thin or empty.
4. **Bounded verification passes**: Inspect in one batched sweep (all needed viewports/themes/branches together), fix root causes in one consolidated batch, and run at most **one** confirmation pass before closing out.
5. **Delete-First on explicit direction rejection**: When the user explicitly rejects the current UI/visual direction (e.g., *"太工程味 / 重做"*), stop reskinning bloated cards or CSS shells and run `craft-architecture`'s **Delete-First Stop Line** assessment (replace the view/style shell cleanly while keeping verified data contracts intact) before editing.

---

## 2. Surface-Aware Rubric (Pick the Right Yardstick First)

Before judging density or visual restraint, identify the primary role of the surface under review:

- **Marketing / Landing**: Strong single focal point, generous breathing room, deliberate typographic scale, high-craft hero imagery or real product UI.
- **Product / App / Dashboard**: Scanability, predictable grids, restrained surfaces, clear active/selected/error states, compact yet breathable spacing, tabular numbers (`tabular-nums`).
- **Reading / Documentation**: Calm hierarchy, comfortable measure (`55–75ch` Latin / `30–42` CJK chars per line), generous line height, clear code/callout contrast.
- **Visual Deliverable (Cover / Card / Static Prototype)**: Safe outer margins, pixel-clean alignment, sharp DPR assets (zero blur, stretch, or white halos), zero unintended font fallback drift.

Never critique a dense productivity tool with landing-page emptiness, nor ship a marketing page with cramped admin density.

---

## 3. Objective Static Pre-Scan (Run First)

Run the bundled zero-dependency scanner before inspecting or editing:

```bash
node <this-skill-dir>/scripts/scan-visual.mjs <target-path> [extra-target-paths...]
```

Use `--strict` to fail on `high`-severity defects, `--max-files` truncation, or `filesScanned === 0` (preventing false PASS on empty/wrong scopes); use `--json` for structured output.

Baseline issues surfaced automatically:
- `raw-error-code-leak` (`high` / `medium`): `high` when JSX/TSX text children render raw unmapped `{error.code}` / `{err.code}` / `{*.errorCode}` or user-facing alert/toast APIs output raw internal error codes; `medium` when UI text hardcodes internal error-code suffix literals (e.g., `CODEX_MANAGED_EXEC_UNAVAILABLE`, `ERR_*`) outside `<code>`/`<pre>`.
- `low-contrast-text` (`high` / `medium`): Real WCAG 2.1 contrast calculation on CSS + Tailwind pairs (including `dark:` variants and `/alpha` compositing) plus washed-out gray text warnings.
- `img-missing-alt` (`high`): `<img>` tags missing valid `alt` attributes (`alt=""` for purely decorative imagery).
- `emoji-as-ui-icon` (`medium`): Raw Emoji inside interactive/UI chrome (`<button>`, `<a>`, headings, tabs, nav, badges).
- `small-hit-target` (`medium`): Interactive controls declaring `< 32px` on either width or height without valid safe target fallbacks.
- `dark-mode-gap` (`medium`): Hardcoded light utilities (`bg-white`, `text-gray-900`, `border-gray-200`) missing matching `dark:*` color overrides in dark-mode repositories.
- `unstyled-status-region` (`low`): Bare non-empty `<div role="status|alert">` / `<p role="status|alert">` lacking styling attributes, spread/shorthand hooks, or matching `[role="status"|"alert"]` CSS rules — early lead to inspect layout, contrast, and container clipping live.
- `hardcoded-design-tokens` (`low`): Scattered raw hex colors or arbitrary pixel font sizes without centralized `:root` / `@theme` tokens.

---

## 4. Seven-Axis Designer Audit

For concrete numerical calipers (spacing law, CJK/Latin line-height, nested border-radius math, 3-tier dark surfaces) and Before → After anti-slop fixes, read [design-craft-playbook.md](./references/design-craft-playbook.md) whenever doing structural polish or full-canvas QA.

Audit every screen in scope across 7 axes:
1. **Hierarchy & Single Focal Point**: One unmistakable primary action per region; eliminate competing filled primary buttons and flat headings.
2. **Alignment & Inner-Tight / Outer-Loose Rhythm**: Shared vertical/horizontal rails on a 4/8px scale (`inner element gap < container padding <= outer module gap`); eliminate card-in-card nesting and heavy 1px divider grids.
3. **Typography & Bilingual / Numeric Precision**: Clear 4-tier scale; readable line-height (`1.5–1.6` Latin, `1.65–1.75` CJK); `tabular-nums` + right-alignment on numeric tables; explicit wrapping/truncation rules.
4. **Contrast & Light/Dark Surface Depth**: Body text `>= 4.5:1`, large text & key UI borders `>= 3:1`; light mode uses subtle tonal separation + soft borders, dark mode uses stepped dark-gray elevation (never mechanical pure-black inversion or bright white image halos).
5. **Iconography & Asset Craft**: Replace functional UI chrome Emoji (nav, buttons, tabs, status chrome) with one unified SVG icon set (matching stroke weight, optical center, `45–55%` icon-to-container fill so icons breathe) — exempting user-generated content, emoji pickers/reactions, or briefs that explicitly request playful emoji; official brand logos only; crisp `object-cover` imagery with zero distortion or bad crops.
6. **Control Semantics & 6-State Completeness**: Static badges/toasts must look unmistakably different from clickable buttons; verify `hover`, `focus-visible`, `active`, `disabled`, `loading`, and actionable `empty` / `error` states.
7. **Edge-Content Resilience**: Stress-check long titles, unbreakable URLs/tokens, `0`-item states, large numbers, and narrow mobile (`375–390px`) reflow with zero accidental horizontal scroll.

---

## 5. Fix at Source & Bounded 4-Step Inspection Loop

1. **Fix at the Single Source of Truth** *(only when code edits are authorized; skip edits in Read-Only Audit Mode)*: Consolidate semantic CSS variables / theme tokens (`--surface`, `--ink`, `--ink-muted`, `--border`) and shared components first — avoid one-off `!important` patches. Clean up adjacent siblings along the same alignment axis within authorized scope.
2. **Re-run `scan-visual.mjs`** to confirm targeted static findings dropped to `0` (or explicitly note justified exceptions).
3. **Execute the 4-Step Live Inspection + Orthogonal Branch Matrix** in [canvas-qa-matrix.md](./references/canvas-qa-matrix.md) on the real rendered app or exported artifact (zoomed-out focal balance → 100% rail/truncation + orthogonal coverage across affected entries, conditional render branches, and empty/error states → Dark Mode check → `375–390px` Mobile check). Never claim visual checks passed without looking at rendered output across every affected independent render branch.
4. **Deliver a Clear Preflight Verdict**: Report `PASS`, `FIX REQUIRED`, or `BLOCK` (separating **Blockers** from **Polish** items), static scan before/after deltas, and exact environments visually verified vs unverified. Respect repository commit rules — never auto-commit or push unless explicitly authorized.
5. **Optional Selectable Design Director Critique *(Explicit-Only — Never Auto-Trigger)***: Only when the user explicitly requests a Design Director critique (naming **Codex / 小柯** *"让小柯审下视觉" / "让小柯自己看看页面"*, **Antigravity / 小安** *"你当设计总监审一下"*, or a **fresh zero-context `self` subagent** *"派干净子代理当设计总监看看"* — or defaulting to the non-author side if unnamed), run `codex-worker`'s `review.md §3c` (if installed; otherwise run an equivalent 1-round zero-code-edit live walkthrough + Portfolio Test verified unchanged via `git status --short` and `git diff`) — preferring live autonomous exploration when a preview URL/app is running and falling back to screenshots only for static/offline deliverables.
