# Safe Commercial Font Alternatives (OFL-1.1 / Apache-2.0 / MIT)

When `scan-fonts.mjs` flags a paid, proprietary, or platform-locked typeface, replace it with an open-licensed alternative that preserves the intended typographic voice.

## Latin Sans-Serif

| Flagged / Restricted Font | Safe Open Alternative | License | Typographic Voice |
| :--- | :--- | :--- | :--- |
| `SF Pro` / `Helvetica Neue` / `Helvetica` | `Inter` / `Geist` / `Public Sans` | OFL-1.1 | Crisp Neo-Grotesque UI clarity |
| `Proxima Nova` / `Avenir` / `Circular` / `Gilroy` | `Plus Jakarta Sans` / `Outfit` / `Manrope` | OFL-1.1 | Geometric warmth, modern SaaS |
| `Gotham` / `Futura` | `Montserrat` / `DM Sans` / `Space Grotesk` | OFL-1.1 | Bold geometric headings |
| `DIN` / `FF DIN` | `Barlow` / `Barlow Condensed` / `Space Grotesk` | OFL-1.1 | Industrial / technical display |
| `Graphik` / `Suisse Int'l` / `Söhne` | `IBM Plex Sans` / `Instrument Sans` / `Schibsted Grotesk` | OFL-1.1 | Editorial precision, Swiss restraint |

## Latin Serif

| Flagged / Restricted Font | Safe Open Alternative | License | Typographic Voice |
| :--- | :--- | :--- | :--- |
| `New York` / `Georgia` | `Newsreader` / `Source Serif 4` / `Lora` | OFL-1.1 | High-legibility editorial text |
| `Adobe Garamond` / `Minion Pro` | `EB Garamond` / `Crimson Pro` | OFL-1.1 | Classical book serif |
| `Editorial New` / `Tiempos` | `Instrument Serif` / `Fraunces` / `Playfair Display` | OFL-1.1 | High-contrast display serif |

## Monospace / Technical

| Flagged / Restricted Font | Safe Open Alternative | License | Typographic Voice |
| :--- | :--- | :--- | :--- |
| `SF Mono` / `Menlo` / `Consolas` | `JetBrains Mono` / `Geist Mono` / `IBM Plex Mono` | OFL-1.1 | Sharp code & blueprint annotations |
| CJK + Latin Monospace | `Maple Mono CN` / `Sarasa Mono SC` | OFL-1.1 | Aligned Latin + CJK technical tables |

## Chinese / CJK

| Flagged / Restricted Font | Safe Open Alternative | License | Typographic Voice |
| :--- | :--- | :--- | :--- |
| `PingFang SC` / `Microsoft YaHei` / `Hiragino Sans GB` / `方正兰亭黑` / `汉仪旗黑` | `Noto Sans SC` / `Source Han Sans SC` (`思源黑体`) | OFL-1.1 | Clean modern sans for UI & print |
| `Songti SC` / `SimSun` / `方正书宋` | `Noto Serif SC` / `Source Han Serif SC` (`思源宋体`) | OFL-1.1 | Crisp editorial & literary serif |
| `KaiTi` / `FangSong` / `楷体` / `仿宋` | `LXGW WenKai` (`霞鹜文楷`) / `Zhuque Fangsong` (`朱雀仿宋`) | OFL-1.1 | Humanist calligraphic warmth |
| Trendy display / poster CJK | `Smiley Sans` (`得意黑`) | OFL-1.1 | Condensed italic poster impact |

## Hosting Note (Mainland China & Offline-Resilient Apps)

- Prefer **self-hosted OFL `.woff2` subsets** (with the official `OFL.txt` in the same font directory) or **`@fontsource/*`** npm packages rather than runtime `fonts.googleapis.com` links, avoiding network timeouts, FOUT flicker, and third-party privacy/CDN dependencies.

## Recommended Production Stacks (Copy-Paste Ready)

```css
/* Bilingual modern UI (Zero proprietary font names) */
--font-sans: 'Inter', 'Noto Sans SC', system-ui, sans-serif;

/* Editorial / magazine */
--font-serif: 'Newsreader', 'Noto Serif SC', serif;

/* Precision engineering / code */
--font-mono: 'JetBrains Mono', ui-monospace, monospace;
```
