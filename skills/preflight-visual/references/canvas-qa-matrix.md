# Full-Canvas Pre-Ship Visual QA Matrix

Static scanning (`scan-visual.mjs`) catches mechanical hygiene issues, but **never** replaces looking at the rendered canvas. Follow the bounded 4-step inspection pass below and report truthfully what was visually verified.

---

## 1. Bounded 4-Step Live Inspection Pass

Capture/inspect all needed states in **one batched pass**, fix root causes in **one batch**, and run at most **one** confirmation check:

1. **Step 1 · Zoomed-Out Focal & Rhythm Check**:
   - View the full screen at a glance. Is there one clear primary focal point? Are outer safe margins generous and symmetric? Does any cluster feel cramped while another feels hollow?
2. **Step 2 · 100% Alignment, Typography & Asset Sweep**:
   - Trace vertical left/right rails and horizontal baselines across headers, cards, forms, and adjacent sibling regions.
   - Check CJK/Latin line-height, numeric alignment (`tabular-nums`), long-string truncation/overflow, SVG icon breathing room (`45–55%`), and image sharpness/cropping (zero blur, distortion, or white halos).
   - **Beyond default resting screens — Orthogonal Entry × Branch × Error-State Coverage**: Before screenshotting, enumerate from real source code every affected **entry point** (e.g., Chat vs. Work), every **reachable conditional render branch** (including confirming whether legacy branches are deleted or still reachable), and every **empty / loading / real error state**. Cover them **orthogonally** (avoid full Cartesian-product explosion): inspect each independent render implementation, key density/count boundary, and independent error presentation at least once live (shared implementations may be consolidated once entry wiring is verified). Also inspect conditionally rendered overlays and `role="status"` / `role="alert"` regions in their active state *(run the full 4-state interaction loop in `craft-ux-motion`)*.
3. **Step 3 · Dark Mode Parity Check** *(whenever dark theme is supported)*:
   - Inspect every surface, border, input, popover, chart, badge, and raster image in dark mode. Catch unadapted bright white slabs, invisible dark ink, harsh neon saturation, or white-edged transparent images.
4. **Step 4 · Narrow Mobile Check (`375–390px`)** *(for responsive web/mobile UI)*:
   - Confirm zero accidental horizontal overflow, readable type scale, non-colliding buttons/tabs, reachable `>= 44×44px` touch targets, and unobstructed sticky bars.

---

## 2. Seven-Axis Verification Matrix

> **Respect Intentional Design**: Never flag intentional choices explicitly defined by the project's `DESIGN.md` (such as full-bleed hero imagery, emoji reaction/picker controls, or sharp `0px` brutalist edges) as Blockers.

| Axis | What to Verify Live | Blocker (Fail) vs Polish |
| :--- | :--- | :--- |
| **1. Hierarchy & Focus** | Primary CTA clarity, heading-to-body contrast, visual clutter | **Blocker**: Primary action buried or indistinguishable; **Polish**: Demote competing accent buttons |
| **2. Alignment & Margins** | Shared grid rails, `inner < padding <= outer` rhythm, safe viewport/canvas edges, conditional layer stacking | **Blocker**: Overlapping/occluded text (e.g. unlayered overlay or mirror covering input text) or unintended edge/border-radius clipping (excluding intentional full-bleed media); **Polish**: 1–3px alignment drift or uneven sibling gaps |
| **3. Typography & Wrapping** | Scale, CJK/Latin line height, `tabular-nums`, truncation, long strings | **Blocker**: Text clipped/unreadable or breaks layout; **Polish**: Tighten display tracking, align numbers |
| **4. Contrast & Themes** | WCAG AA `>= 4.5:1` body / `>= 3:1` large & borders in Light and Dark | **Blocker**: Washed-out illegible text or broken dark-mode surfaces; **Polish**: Refine subtle border/surface stepping |
| **5. Icons & Media** | Consistent SVG icons, container breathing room, `alt`, aspect ratio, DPR sharpness | **Blocker**: Broken/stretched images, missing informative `alt`, raw Emoji replacing functional chrome (when not exempted by `DESIGN.md`/content); **Polish**: Balance optical centering & stroke weight |
| **6. Control Semantics & Real-State Integrity** | Badges vs buttons, `hover`/`focus-visible`/`active`/`disabled`/`loading`/`empty`/`error`, entry/branch parity | **Blocker**: Raw internal error codes or engineering identifiers leaked into user-facing UI (e.g., `CODEX_MANAGED_EXEC_UNAVAILABLE`), visibly duplicated titles/copy, semantic-breaking error placeholders (e.g., red exclamation icon replacing a user/agent avatar), missing keyboard focus ring, interactive target `< 24×24px` violating WCAG 2.2 SC 2.5.8 (when no exception applies), or primary mobile touch target `< 44×44px`; **Polish**: Expand dense desktop controls toward `32–36px` product target & unify sibling heights |
| **7. Multi-Viewport / Medium** | Desktop (`1280px+`), Mobile (`375–390px`), or exported cover/card dimensions | **Blocker**: Horizontal scroll trap, cropped faces/text on covers; **Polish**: Improve narrow-screen rhythm |

---

## 3. Preflight Verdict Criteria & Report Template

The three verdicts are **strictly mutually exclusive** (evaluate in order):

1. **`BLOCK`**: Any unresolved `high`-severity static finding (including `raw-error-code-leak`) OR any unresolved visual Blocker (including leaked raw error codes, duplicate headings/copy, or broken error-state semantics) across inspected entries/branches/viewports/themes.
2. **`FIX REQUIRED`**: Zero Blockers, **but** any of the following holds:
   - Unresolved `medium` static findings or actionable Polish items remain;
   - Static scan was truncated (`truncated: true` via `--max-files`) or scanned `0` supported source files on a UI target;
   - One or more applicable viewports, themes, entry points, independent conditional render branches, or empty/error states have not yet been visually verified (single-branch sampling can NEVER pass).
3. **`PASS`**: Complete, non-truncated scan (`truncated: false`, `filesScanned > 0`), zero `high` static findings, zero visual Blockers, and all applicable viewports, themes, entries, independent conditional branches, and error states visually verified with no blocking gaps.

```markdown
### Visual Preflight Report
- **Verdict**: PASS | FIX REQUIRED | BLOCK
- **Scope & Surface Mode**: Targeted (<area>) | Full-Canvas Pre-Ship · (Marketing / Product App / Docs / Visual Deliverable)
- **Static Pre-Scan Delta (`scan-visual.mjs`)**:
  - `raw-error-code-leak`: X -> Y
  - `low-contrast-text`: X -> Y
  - `img-missing-alt`: X -> Y
  - `emoji-as-ui-icon`: X -> Y
  - `small-hit-target`: X -> Y
  - `dark-mode-gap`: X -> Y
  - `unstyled-status-region`: X -> Y
  - `hardcoded-design-tokens`: X -> Y
- **Fixes Applied** *(grouped by Blocker / Polish, noting adjacent regions cleaned)*:
  1. [Blocker] <Before -> After>
  2. [Polish] <Before -> After>
- **Live Verification Coverage**:
  - Entries Verified: <list every affected entry point, e.g., Work, Direct Chat>
  - Conditional Branches Verified: <list every independent render branch / key boundary>
  - Empty & Error States Verified: <list empty/loading/real failure states checked for human-readable copy>
  - Viewports & Themes: Desktop (`1280px+`) / Mobile (`390px`) / Light & Dark / 4-Step Canvas Sweep
  - Not verified (if any): <explicitly state why — any applicable gap blocks PASS>
```
