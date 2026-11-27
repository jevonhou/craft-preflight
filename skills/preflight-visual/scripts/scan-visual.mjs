import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXTENSIONS = new Set(['.css', '.scss', '.sass', '.less', '.html', '.htm', '.tsx', '.jsx', '.vue', '.svelte']);
const SKIPPED_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', '.nuxt',
  '.svelte-kit', '.turbo', 'vendor', '.cache', 'Pods', '.output',
]);

const NAMED_COLORS = Object.assign(Object.create(null), {
  white: '#ffffff', black: '#000000',
  gray: '#808080', grey: '#808080', darkgray: '#a9a9a9', darkgrey: '#a9a9a9',
  silver: '#c0c0c0', lightgray: '#d3d3d3', lightgrey: '#d3d3d3',
  gainsboro: '#dcdcdc', whitesmoke: '#f5f5f5', dimgray: '#696969', dimgrey: '#696969',
  red: '#ff0000', blue: '#0000ff', green: '#008000', yellow: '#ffff00',
});

const DEFAULT_TW_PALETTE = {
  white: '#ffffff',
  black: '#000000',
  slate: { 50: '#f8fafc', 100: '#f1f5f9', 200: '#e2e8f0', 300: '#cbd5e1', 400: '#94a3b8', 500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1e293b', 900: '#0f172a', 950: '#020617' },
  gray: { 50: '#f9fafb', 100: '#f3f4f6', 200: '#e5e7eb', 300: '#d1d5db', 400: '#9ca3af', 500: '#6b7280', 600: '#4b5563', 700: '#374151', 800: '#1f2937', 900: '#111827', 950: '#030712' },
  zinc: { 50: '#fafafa', 100: '#f4f4f5', 200: '#e4e4e7', 300: '#d4d4d8', 400: '#a1a1aa', 500: '#71717a', 600: '#52525b', 700: '#3f3f46', 800: '#27272a', 900: '#18181b', 950: '#09090b' },
  neutral: { 50: '#fafafa', 100: '#f5f5f5', 200: '#e5e5e5', 300: '#d4d4d4', 400: '#a3a3a3', 500: '#737373', 600: '#525252', 700: '#404040', 800: '#262626', 900: '#171717', 950: '#0a0a0a' },
  stone: { 50: '#fafaf9', 100: '#f5f5f4', 200: '#e7e5e4', 300: '#d6d3d1', 400: '#a8a29e', 500: '#78716c', 600: '#57534e', 700: '#44403c', 800: '#292524', 900: '#1c1917', 950: '#0c0a09' },
  red: { 50: '#fef2f2', 100: '#fee2e2', 200: '#fecaca', 300: '#fca5a5', 400: '#f87171', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b', 900: '#7f1d1d' },
  amber: { 50: '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f' },
  yellow: { 50: '#fefce8', 100: '#fef9c3', 200: '#fef08a', 300: '#fde047', 400: '#facc15', 500: '#eab308', 600: '#ca8a04', 700: '#a16207', 800: '#854d0e', 900: '#713f12' },
  emerald: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b' },
  teal: { 50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a' },
  blue: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a' },
  indigo: { 50: '#eef2ff', 100: '#e0e7ff', 200: '#c7d2fe', 300: '#a5b4fc', 400: '#818cf8', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81' },
};

function createPalette() {
  const palette = Object.create(null);
  for (const [k, v] of Object.entries(DEFAULT_TW_PALETTE)) {
    palette[k] = typeof v === 'string' ? v : Object.assign(Object.create(null), v);
  }
  return palette;
}

const WASHED_OUT_TW_TEXT = new Set([
  'text-gray-200', 'text-gray-300',
  'text-slate-200', 'text-slate-300',
  'text-zinc-200', 'text-zinc-300',
  'text-neutral-200', 'text-neutral-300',
  'text-stone-200', 'text-stone-300',
]);

const LIGHT_ONLY_BG = /^bg-(?:white|gray-(?:50|100)|slate-(?:50|100)|zinc-(?:50|100)|neutral-(?:50|100)|stone-(?:50|100))$/;
const LIGHT_ONLY_TEXT = /^text-(?:black|gray-(?:800|900|950)|slate-(?:800|900|950)|zinc-(?:800|900|950)|neutral-(?:800|900|950)|stone-(?:800|900|950))$/;
const LIGHT_ONLY_BORDER = /^border-(?:gray-(?:100|200)|slate-(?:100|200)|zinc-(?:100|200)|neutral-(?:100|200))$/;

const NON_COLOR_BG = new Set([
  'none', 'auto', 'cover', 'contain', 'bottom', 'center', 'left', 'right', 'top',
  'fixed', 'local', 'scroll', 'repeat', 'no-repeat', 'repeat-x', 'repeat-y',
  'clip-border', 'clip-padding', 'clip-content', 'clip-text',
  'origin-border', 'origin-padding', 'origin-content', 'gradient-to-t', 'gradient-to-b', 'gradient-to-l', 'gradient-to-r',
]);
const NON_COLOR_TEXT = new Set([
  'xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl',
  'left', 'center', 'right', 'justify', 'start', 'end',
  'wrap', 'nowrap', 'balance', 'pretty', 'ellipsis', 'clip',
]);
const NON_COLOR_BORDER = new Set([
  '0', '2', '4', '8', 't', 'r', 'b', 'l', 'x', 'y', 's', 'e',
  'solid', 'dashed', 'dotted', 'double', 'hidden', 'none', 'collapse', 'separate',
]);

function* sourceFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const filename = path.join(dir, entry.name);
    if (entry.isDirectory() && !SKIPPED_DIRS.has(entry.name)) yield* sourceFiles(filename);
    if (entry.isFile() && EXTENSIONS.has(path.extname(entry.name).toLowerCase())) yield filename;
  }
}

function stripComments(source) {
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|<!--[\s\S]*?(?:-->|$)|\b(?:url\([^)]*\)|(?:https?|ftp|file):\/\/[^\s<>"'`]+)|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`/gi;
  return source.replace(tokens, (token) => (
    /^[/<]/.test(token) ? token.replace(/[^\r\n]/g, ' ') : token
  ));
}

function maskQuotedStrings(cssDecls) {
  return cssDecls.replace(/"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/g, (s) => ' '.repeat(s.length));
}

// Strict O(n) linear CSS block scanner — immune to quadratic regex backtracking on long comments or data: URLs
function extractCssBlocksLinear(css) {
  const blocks = [];
  let segStart = 0;
  let quote = null;
  const stack = [];

  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ';') {
      if (stack.length === 0) segStart = i + 1;
      continue;
    }
    if (ch === '{') {
      const selector = css.slice(segStart, i).trim();
      stack.push({ selector, declStart: i + 1, hasChildBlock: false });
      if (stack.length > 1) stack[stack.length - 2].hasChildBlock = true;
      segStart = i + 1;
      continue;
    }
    if (ch === '}') {
      const top = stack.pop();
      if (top && !top.hasChildBlock) {
        blocks.push({
          selector: top.selector,
          decls: css.slice(top.declStart, i),
          declStart: top.declStart,
        });
      }
      segStart = i + 1;
    }
  }
  return blocks;
}

function indexToLineMapper(source) {
  const lines = source.split(/\r?\n/);
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return (index) => {
    let low = 0;
    let high = starts.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (starts[mid] <= index) low = mid + 1;
      else high = mid - 1;
    }
    const line = Math.max(1, high + 1);
    return { line, snippet: (lines[line - 1] ?? '').trim() };
  };
}

export function parseCssColor(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  const trimmed = raw.replace(/!important\b/gi, '').trim().toLowerCase();
  if (Object.hasOwn(NAMED_COLORS, trimmed)) return parseCssColor(NAMED_COLORS[trimmed]);

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  const rgb = /^rgb\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)$/i.exec(trimmed);
  if (rgb) {
    const values = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    if (values.every((v) => v >= 0 && v <= 255)) return values;
  }

  const hsl = /^hsl\(\s*([+-]?\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*\)$/i.exec(trimmed);
  if (hsl) {
    const h = ((Number(hsl[1]) % 360) + 360) % 360;
    const s = Math.min(100, Math.max(0, Number(hsl[2]))) / 100;
    const l = Math.min(100, Math.max(0, Number(hsl[3]))) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let [r, g, b] = [0, 0, 0];
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  return null;
}

// Per CSS Cascade: !important declarations win over normal declarations; last wins within each tier
function pickWinningDecl(matches) {
  let lastNormal = null;
  let lastImportant = null;
  for (const m of matches) {
    if (/!important\b/i.test(m[1])) lastImportant = m;
    else lastNormal = m;
  }
  return lastImportant ?? lastNormal;
}

function extractCssBackgroundColor(raw) {
  if (!raw) return null;
  const trimmed = raw.replace(/!important\b/gi, '').trim();
  const fnMatch = /\b(?:rgb|hsl)\(\s*[^)]+\)/i.exec(trimmed);
  if (fnMatch) return { raw: fnMatch[0], rgb: parseCssColor(fnMatch[0]) };
  const firstToken = trimmed.split(/\s+/)[0];
  const rgb = parseCssColor(firstToken);
  return rgb ? { raw: firstToken, rgb } : null;
}

function parseTailwindColorWithAlpha(token, prefix, palette) {
  if (!token.startsWith(prefix)) return null;
  const rawRest = token.slice(prefix.length);
  const slashIdx = rawRest.indexOf('/');
  const colorPart = slashIdx >= 0 ? rawRest.slice(0, slashIdx) : rawRest;
  let alpha = 1;
  if (slashIdx >= 0) {
    const alphaRaw = rawRest.slice(slashIdx + 1);
    const arbAlpha = /^\[(\d*\.?\d+)(%?)\]$/.exec(alphaRaw);
    if (arbAlpha) {
      alpha = arbAlpha[2] ? Number(arbAlpha[1]) / 100 : Number(arbAlpha[1]);
    } else if (/^\d{1,3}$/.test(alphaRaw)) {
      alpha = Number(alphaRaw) / 100;
    } else {
      return null;
    }
    if (Number.isNaN(alpha) || alpha < 0 || alpha > 1) return null;
  }

  let rgb = null;
  const arb = /^\[(#[0-9a-f]{3}|#[0-9a-f]{6})\]$/i.exec(colorPart);
  if (arb) {
    rgb = parseCssColor(arb[1]);
  } else if (colorPart === 'white' || colorPart === 'black') {
    rgb = parseCssColor(palette[colorPart]);
  } else {
    const m = /^([a-z]+)-(\d{2,3})$/.exec(colorPart);
    if (m && Object.hasOwn(palette, m[1])) {
      const hex = palette[m[1]]?.[m[2]];
      if (hex) rgb = parseCssColor(hex);
    }
  }
  return rgb ? { rgb, alpha } : null;
}

function compositeOver(fgRgb, alpha, bgRgb) {
  if (alpha >= 1) return fgRgb;
  return [
    Math.round(fgRgb[0] * alpha + bgRgb[0] * (1 - alpha)),
    Math.round(fgRgb[1] * alpha + bgRgb[1] * (1 - alpha)),
    Math.round(fgRgb[2] * alpha + bgRgb[2] * (1 - alpha)),
  ];
}

function relativeLuminance([r, g, b]) {
  const linear = [r, g, b].map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastRatio(rgbA, rgbB) {
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parsePx(value) {
  if (!value) return null;
  const m = /^(\d+(?:\.\d+)?)px$/i.exec(value.trim());
  return m ? Number(m[1]) : null;
}

function twSpacingToPx(val) {
  if (/^\d+(?:\.\d+)?$/.test(val)) return Number(val) * 4;
  const arb = /^\[(\d+(?:\.\d+)?)px\]$/.exec(val);
  return arb ? Number(arb[1]) : null;
}

function isDarkColorUtility(token, kind) {
  if (!token.startsWith(`dark:${kind}-`)) return false;
  const rest = token.slice(`dark:${kind}-`.length).split('/')[0];
  if (!rest) return false;
  if (kind === 'bg' && NON_COLOR_BG.has(rest)) return false;
  if (kind === 'text' && (NON_COLOR_TEXT.has(rest) || /^\[\d+(?:\.\d+)?(?:px|rem|em)\]$/.test(rest))) return false;
  if (kind === 'border' && (NON_COLOR_BORDER.has(rest) || /^[trblxyse]-\d+$/.test(rest))) return false;
  return true;
}

function isLargeTailwindText(baseTokens) {
  let px = null;
  for (const t of baseTokens) {
    if (/^text-(?:2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl)$/.test(t)) return true;
    if (t === 'text-xl') px = 20;
    const arb = /^text-\[(\d+(?:\.\d+)?)px\]$/.exec(t);
    if (arb) px = Number(arb[1]);
  }
  const isBold = baseTokens.some((t) => /^font-(?:bold|extrabold|black)$/.test(t));
  return (px !== null && px >= 24) || (px !== null && px >= 18.66 && isBold);
}

function extractClassTokens(attrs) {
  // Direct static class="...", className="...", or className={"..."}
  const direct = /(?<![\w:-])(?:class|className)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/.exec(attrs);
  if (direct) {
    const str = direct[1] ?? direct[2] ?? direct[3] ?? '';
    return str ? str.split(/\s+/).filter(Boolean) : [];
  }
  // Support shadcn / React className={cn("...", '...')} / clsx(...) / twMerge(...)
  const helper = /(?<![\w:-])className\s*=\s*\{\s*(?:cn|clsx|cx|twMerge|classNames)\s*\(([\s\S]*?)\)\s*\}/.exec(attrs);
  if (helper) {
    // Only extract unconditional string arguments (top-level strings not preceded by `&&` or `?` or `:`)
    const argStr = helper[1];
    const collected = [];
    for (const m of argStr.matchAll(/(?:^|,)\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)')/g)) {
      const chunk = m[1] ?? m[2] ?? '';
      for (const tok of chunk.split(/\s+/)) if (tok) collected.push(tok);
    }
    return collected;
  }
  return [];
}

function extractEmojis(text) {
  const matches = text.match(/\p{Extended_Pictographic}/gu) ?? [];
  return [...new Set(matches.filter((ch) => !/^[©®™#*\d]$/.test(ch)))];
}

function collectCssThemeOverrides(filesData, repo) {
  for (const { source, ext } of filesData) {
    const code = stripComments(source);
    const isStyleFile = ['.css', '.scss', '.sass', '.less'].includes(ext);
    if (!isStyleFile && !/<style\b/i.test(code)) continue;
    const chunks = isStyleFile
      ? [code]
      : [...code.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
    for (const chunk of chunks) {
      for (const block of extractCssBlocksLinear(chunk)) {
        const isTheme = /^@theme\b/i.test(block.selector);
        const isTokenBlock = isTheme || /:root\b|\[data-theme/i.test(block.selector);
        if (!isTokenBlock) continue;
        const decls = maskQuotedStrings(block.decls);
        if (/(?<![\w-])--(?:color|surface|bg|ink|fg|border|accent|text-color)(?:-[\w-]+)?\s*:/i.test(decls)) {
          repo.hasColorTokens = true;
        }
        if (/(?<![\w-])--(?:font-size|text-size|type-scale|fs|text)-[\w-]+\s*:/i.test(decls)
          && !/(?<![\w-])--text-color\b/i.test(decls)) {
          repo.hasFontSizeTokens = true;
        }
        if (isTheme) {
          // Apply Tailwind v4 @theme --color-<family>-<shade> overrides into scan palette
          for (const m of decls.matchAll(/--color-([a-z]+)-(\d{2,3})\s*:\s*([^;\r\n]+)/gi)) {
            const family = m[1].toLowerCase();
            const shade = m[2];
            const val = m[3].trim();
            if (parseCssColor(val)) {
              if (!Object.hasOwn(repo.twPalette, family)) repo.twPalette[family] = Object.create(null);
              if (typeof repo.twPalette[family] === 'object') {
                repo.twPalette[family][shade] = val;
                repo.overriddenTwColors.add(`text-${family}-${shade}`);
              }
            }
          }
        }
      }
    }
  }
}

function scanFile(source, relFile, ext, repo) {
  const code = stripComments(source);
  const locate = indexToLineMapper(source);
  const findings = [];
  const seen = new Set();

  const add = (index, rule, severity, detail) => {
    const { line, snippet } = locate(index);
    const key = `${line}:${rule}:${detail.slice(0, 40)}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ rule, severity, file: relFile, line, snippet, detail });
  };

  if (/\bdark:|\bprefers-color-scheme\s*:\s*dark\b|data-theme\s*=\s*["']dark["']|\.dark\b/.test(code)) {
    repo.darkModeEnabled = true;
  }

  // 1. CSS rules: linear O(n) block scan, !important-aware WCAG contrast, and token stats
  const isStyleFile = ['.css', '.scss', '.sass', '.less'].includes(ext);
  if (isStyleFile || /<style\b/i.test(code)) {
    const chunks = isStyleFile
      ? [{ body: code, offset: 0 }]
      : [...code.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => ({
          body: m[1],
          offset: m.index + m[0].indexOf('>') + 1,
        }));

    for (const { body, offset } of chunks) {
      for (const block of extractCssBlocksLinear(body)) {
        const selector = block.selector;
        const decls = maskQuotedStrings(block.decls);
        const declBaseOffset = offset + block.declStart;
        const isTokenBlock = /^@theme\b|:root\b|\[data-theme/i.test(selector);
        const isDarkSelector = /\.dark\b|\[data-theme=["']dark["']\]/i.test(selector);

        if (!isTokenBlock) {
          for (const hex of decls.matchAll(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi)) {
            repo.hardcodedColors.add(hex[0].toLowerCase());
            repo.colorHotspots.set(relFile, (repo.colorHotspots.get(relFile) ?? 0) + 1);
          }
          for (const fsMatch of decls.matchAll(/(?<![\w-])font-size\s*:\s*(\d+(?:\.\d+)?px)/gi)) {
            repo.hardcodedFontSizes.add(fsMatch[1].toLowerCase());
            repo.fontSizeHotspots.set(relFile, (repo.fontSizeHotspots.get(relFile) ?? 0) + 1);
          }
        }

        const winColor = pickWinningDecl([...decls.matchAll(/(?<![\w-])color\s*:\s*([^;\r\n]+)/gi)]);
        const winBg = pickWinningDecl([...decls.matchAll(/(?<![\w-])background(?:-color)?\s*:\s*([^;\r\n]+)/gi)]);
        const winFs = pickWinningDecl([...decls.matchAll(/(?<![\w-])font-size\s*:\s*([^;\r\n]+)/gi)]);
        const winFw = pickWinningDecl([...decls.matchAll(/(?<![\w-])font-weight\s*:\s*([^;\r\n]+)/gi)]);

        const fgRaw = winColor?.[1]?.trim();
        const fgRgb = parseCssColor(fgRaw);
        const bgParsed = extractCssBackgroundColor(winBg?.[1]);

        if (fgRgb && bgParsed?.rgb) {
          const px = parsePx(winFs?.[1]?.replace(/!important\b/gi, '').trim());
          const bold = /^(?:bold|[7-9]00)$/i.test(winFw?.[1]?.replace(/!important\b/gi, '').trim() ?? '');
          const isLarge = (px !== null && px >= 24) || (px !== null && px >= 18.66 && bold);
          const threshold = isLarge ? 3.0 : 4.5;
          const ratio = contrastRatio(fgRgb, bgParsed.rgb);
          if (ratio < threshold) {
            add(
              declBaseOffset + (winColor?.index ?? 0),
              'low-contrast-text',
              'high',
              `Contrast ${ratio.toFixed(2)}:1 (< ${threshold}:1 WCAG AA) between color "${fgRaw}" and background "${bgParsed.raw}".`,
            );
          }
        } else if (fgRgb && !bgParsed && !isDarkSelector && !isTokenBlock) {
          const ratioOnWhite = contrastRatio(fgRgb, [255, 255, 255]);
          const [r, g, b] = fgRgb;
          const isNearGray = Math.max(r, g, b) - Math.min(r, g, b) <= 18;
          if (isNearGray && ratioOnWhite < 2.6 && ratioOnWhite > 1.15) {
            add(
              declBaseOffset + (winColor?.index ?? 0),
              'low-contrast-text',
              'medium',
              `Washed-out gray text color "${fgRaw}" (${ratioOnWhite.toFixed(2)}:1 on white). Verify actual surface contrast meets >= 4.5:1.`,
            );
          }
        }
      }
    }
  }

  // Markup checks apply to HTML / JSX / TSX / Vue / Svelte
  if (!isStyleFile) {
    const quoted = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/.source;
    const expr = String.raw`\{(?:${quoted}|[^{}"'\x60]|\{(?:${quoted}|[^{}"'\x60])*\})*\}`;
    const attrsPattern = String.raw`(?:${quoted}|${expr}|[^<>"'{}\x60])*`;

    // 2. <img> missing alt attribute (supports Vue :alt / v-bind:alt, explicit alt alongside spread, catches alt: undefined)
    const imgRegex = new RegExp(String.raw`<img(?=\s|\/|>)(${attrsPattern})\/?>`, 'gi');
    for (const match of code.matchAll(imgRegex)) {
      const prevChar = match.index > 0 ? code[match.index - 1] : '';
      if (prevChar === '"' || prevChar === "'" || prevChar === '`') continue;
      const attrs = match[1];

      // Check explicit alt={undefined|null} first
      if (/(?:^|\s)(?::|v-bind:)?alt\s*=\s*\{\s*(?:undefined|null)\s*\}/i.test(attrs)) {
        add(
          match.index,
          'img-missing-alt',
          'high',
          '<img> sets alt to undefined/null (use descriptive text, or alt="" if purely decorative).',
        );
        continue;
      }

      // Check explicit alt / :alt / v-bind:alt attribute
      const strippedAttrs = attrs.replace(new RegExp(`${quoted}|${expr}`, 'g'), '');
      if (/(?:^|\s)(?::|v-bind:)?alt(?=\s*=|\s|$)/i.test(strippedAttrs)) {
        continue;
      }

      // Check inline object spread {...{ ... }}
      const inlineSpread = /\{\s*\.\.\.\s*\{([\s\S]*?)\}\s*\}/.exec(attrs);
      if (inlineSpread) {
        const spreadBody = inlineSpread[1];
        const altProp = /\balt\s*:\s*([^,}\r\n]+)/.exec(spreadBody);
        if (!altProp || /^(?:undefined|null)\b/.test(altProp[1].trim())) {
          add(
            match.index,
            'img-missing-alt',
            'high',
            '<img> spreads an inline object missing a valid alt property.',
          );
        }
        continue;
      }

      if (/\{\s*\.\.\./.test(attrs)) continue; // opaque props spread like {...imgProps}

      add(
        match.index,
        'img-missing-alt',
        'high',
        '<img> is missing an alt attribute (use descriptive text, or alt="" if purely decorative).',
      );
    }

    // 3. Emoji used as UI icons inside buttons, links, headings, labels, nav, tabs, badges
    const uiTagRegex = new RegExp(
      String.raw`<(button|a|h[1-6]|label|summary|option|th|dt)(?=\s|>)(${attrsPattern})>([\s\S]*?)<\/\1\s*>`,
      'gi',
    );
    for (const match of code.matchAll(uiTagRegex)) {
      const tag = match[1].toLowerCase();
      const rawBody = match[3];
      if (rawBody.length > 260) continue;
      const visibleText = rawBody.replace(/<[^>]+>/g, ' ').replace(/\{[^}]*\}/g, ' ').trim();
      const emojis = extractEmojis(visibleText);
      if (emojis.length) {
        add(
          match.index,
          'emoji-as-ui-icon',
          'medium',
          `Emoji (${emojis.slice(0, 3).join(' ')}) used inside <${tag}> UI element. Replace with a consistent SVG/icon-library glyph.`,
        );
      }
    }

    const chromeSpanRegex = new RegExp(
      String.raw`<(span|div)(?=\s)(${attrsPattern})>([^<]{1,80})<\/\1\s*>`,
      'gi',
    );
    for (const match of code.matchAll(chromeSpanRegex)) {
      const attrs = match[2];
      if (!/\b(?:icon|badge|chip|tag|tab|nav|pill|btn|menu)\b/i.test(attrs)) continue;
      const emojis = extractEmojis(match[3]);
      if (emojis.length) {
        add(
          match.index,
          'emoji-as-ui-icon',
          'medium',
          `Emoji (${emojis.slice(0, 3).join(' ')}) used in UI chrome <${match[1]}>. Use a formal SVG icon instead.`,
        );
      }
    }

    // 4. Inspect elements with class/className (including cn/clsx), inline style, or MUI sx
    const openTagRegex = new RegExp(String.raw`<([a-zA-Z][\w-]*)(?=\s)(${attrsPattern})\/?>`, 'g');
    for (const match of code.matchAll(openTagRegex)) {
      const tag = match[1].toLowerCase();
      const attrs = match[2];
      const tagIndex = match.index;
      const isInteractive = tag === 'button' || tag === 'a' || /\brole\s*=\s*["']button["']/i.test(attrs);
      const tokens = extractClassTokens(attrs);

      if (tokens.length) {
        for (const token of tokens) {
          const arbHex = /-\[(#[0-9a-f]{3}|#[0-9a-f]{6})\]$/i.exec(token);
          if (arbHex) {
            repo.hardcodedColors.add(arbHex[1].toLowerCase());
            repo.colorHotspots.set(relFile, (repo.colorHotspots.get(relFile) ?? 0) + 1);
          }
          const arbText = /^(?:[a-z-]+:)*text-\[(\d+(?:\.\d+)?)px\]$/.exec(token);
          if (arbText) {
            repo.hardcodedFontSizes.add(`${arbText[1]}px`);
            repo.fontSizeHotspots.set(relFile, (repo.fontSizeHotspots.get(relFile) ?? 0) + 1);
          }
        }

        const baseTokens = tokens.filter((t) => !t.includes(':'));
        const darkTokens = tokens.filter((t) => t.startsWith('dark:') && !t.slice(5).includes(':')).map((t) => t.slice(5));
        const threshold = isLargeTailwindText(baseTokens) ? 3.0 : 4.5;

        const pickColors = (list) => {
          let fg = null;
          let bg = null;
          for (const t of list) {
            const maybeFg = parseTailwindColorWithAlpha(t, 'text-', repo.twPalette);
            if (maybeFg) fg = { token: t, ...maybeFg };
            const maybeBg = parseTailwindColorWithAlpha(t, 'bg-', repo.twPalette);
            if (maybeBg && maybeBg.alpha >= 1) bg = { token: t, ...maybeBg };
          }
          return { fg, bg };
        };

        const baseColors = pickColors(baseTokens);
        if (baseColors.fg && baseColors.bg) {
          const effectiveFg = compositeOver(baseColors.fg.rgb, baseColors.fg.alpha, baseColors.bg.rgb);
          const ratio = contrastRatio(effectiveFg, baseColors.bg.rgb);
          if (ratio < threshold) {
            add(
              tagIndex,
              'low-contrast-text',
              'high',
              `Contrast ${ratio.toFixed(2)}:1 (< ${threshold}:1 WCAG AA) between "${baseColors.fg.token}" and "${baseColors.bg.token}".`,
            );
          }
        } else if (baseColors.fg && WASHED_OUT_TW_TEXT.has(baseColors.fg.token) && !baseColors.bg && !repo.overriddenTwColors.has(baseColors.fg.token)) {
          add(
            tagIndex,
            'low-contrast-text',
            'medium',
            `Washed-out text utility "${baseColors.fg.token}" may fail contrast on light surfaces. Confirm >= 4.5:1 or darken to 500/600+.`,
          );
        }

        if (darkTokens.length) {
          const darkColors = pickColors(darkTokens);
          const dFg = darkColors.fg ?? baseColors.fg;
          const dBg = darkColors.bg ?? baseColors.bg;
          if (dFg && dBg && (darkColors.fg || darkColors.bg)) {
            const effectiveDarkFg = compositeOver(dFg.rgb, dFg.alpha, dBg.rgb);
            const ratio = contrastRatio(effectiveDarkFg, dBg.rgb);
            if (ratio < threshold) {
              add(
                tagIndex,
                'low-contrast-text',
                'high',
                `Dark-mode contrast ${ratio.toFixed(2)}:1 (< ${threshold}:1 WCAG AA) between "${darkColors.fg ? `dark:${darkColors.fg.token}` : baseColors.fg.token}" and "${darkColors.bg ? `dark:${darkColors.bg.token}` : baseColors.bg.token}".`,
              );
            }
          }
        }

        if (isInteractive) {
          let wPx = null;
          let hPx = null;
          let minWPx = 0;
          let minHPx = 0;
          let padX = 0;
          let padY = 0;

          for (const t of baseTokens) {
            let m;
            if ((m = /^(?:w|size)-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) wPx = px;
            }
            if ((m = /^(?:h|size)-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) hPx = px;
            }
            if ((m = /^min-w-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) minWPx = Math.max(minWPx, px);
            }
            if ((m = /^min-h-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) minHPx = Math.max(minHPx, px);
            }
            if ((m = /^p-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) { padX = Math.max(padX, px); padY = Math.max(padY, px); }
            }
            if ((m = /^px-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) padX = Math.max(padX, px);
            }
            if ((m = /^py-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[1]);
              if (px !== null) padY = Math.max(padY, px);
            }
          }

          const badAxes = [];
          if (wPx !== null && wPx < 32 && minWPx < 32 && padX < 12) badAxes.push(`width:${wPx}px`);
          if (hPx !== null && hPx < 32 && minHPx < 32 && padY < 12) badAxes.push(`height:${hPx}px`);
          if (badAxes.length) {
            add(
              tagIndex,
              'small-hit-target',
              'medium',
              `Interactive <${tag}> declares undersized target (${badAxes.join(', ')}). Use >= 32–36px on desktop and >= 44×44px for touch targets.`,
            );
          }
        }

        const hasLightBg = baseTokens.some((t) => LIGHT_ONLY_BG.test(t));
        const hasDarkBg = tokens.some((t) => isDarkColorUtility(t, 'bg'));
        const hasLightText = baseTokens.some((t) => LIGHT_ONLY_TEXT.test(t));
        const hasDarkText = tokens.some((t) => isDarkColorUtility(t, 'text'));
        const hasLightBorder = baseTokens.some((t) => LIGHT_ONLY_BORDER.test(t));
        const hasDarkBorder = tokens.some((t) => isDarkColorUtility(t, 'border'));

        const missing = [];
        if (hasLightBg && !hasDarkBg) missing.push(baseTokens.find((t) => LIGHT_ONLY_BG.test(t)));
        if (hasLightText && !hasDarkText) missing.push(baseTokens.find((t) => LIGHT_ONLY_TEXT.test(t)));
        if (hasLightBorder && !hasDarkBorder) missing.push(baseTokens.find((t) => LIGHT_ONLY_BORDER.test(t)));
        if (missing.length) {
          const { line, snippet } = locate(tagIndex);
          repo.darkModeCandidates.push({
            file: relFile,
            line,
            snippet,
            detail: `Hardcoded light-theme classes (${missing.join(', ')}) without matching dark:* color overrides or semantic tokens.`,
          });
        }
      }

      // Inspect inline style="..." / style={{...}} / MUI sx={{...}} for contrast & small hit targets
      const inlineMatch = /\b(?:style|sx)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\{([\s\S]*?)\}\})/.exec(attrs);
      const styleBody = inlineMatch ? (inlineMatch[1] ?? inlineMatch[2] ?? inlineMatch[3] ?? '') : '';
      if (styleBody) {
        const readColorProp = (propRegex) => {
          const m = [...styleBody.matchAll(propRegex)].at(-1);
          if (!m) return null;
          const raw = (m[1] ?? m[2] ?? '').trim();
          const rgb = parseCssColor(raw);
          return rgb ? { raw, rgb } : null;
        };
        const inlineFg = readColorProp(/(?<![\w-])color\s*:\s*(?:["']([^"']+)["']|([^;,}\r\n]+))/gi);
        const inlineBg = readColorProp(/(?<![\w-])(?:backgroundColor|background-color|background|bgcolor)\s*:\s*(?:["']([^"']+)["']|([^;,}\r\n]+))/gi);
        if (inlineFg && inlineBg) {
          const fsInline = [...styleBody.matchAll(/(?<![\w-])font(?:-size|Size)\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?/gi)].at(-1);
          const fwInline = [...styleBody.matchAll(/(?<![\w-])font(?:-weight|Weight)\s*:\s*['"]?(bold|[7-9]00)['"]?/gi)].at(-1);
          const px = fsInline ? Number(fsInline[1]) : null;
          const isLarge = (px !== null && px >= 24) || (px !== null && px >= 18.66 && Boolean(fwInline));
          const threshold = isLarge ? 3.0 : 4.5;
          const ratio = contrastRatio(inlineFg.rgb, inlineBg.rgb);
          if (ratio < threshold) {
            add(
              tagIndex,
              'low-contrast-text',
              'high',
              `Inline style contrast ${ratio.toFixed(2)}:1 (< ${threshold}:1 WCAG AA) between "${inlineFg.raw}" and "${inlineBg.raw}".`,
            );
          }
        }

        if (isInteractive) {
          const readDim = (propRegex) => {
            const m = [...styleBody.matchAll(propRegex)].at(-1);
            return m ? Number(m[1]) : null;
          };
          const w = readDim(/(?<![\w-])width\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?(?=\s*[;,}]|$)/gi);
          const h = readDim(/(?<![\w-])height\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?(?=\s*[;,}]|$)/gi);
          const minW = readDim(/(?<![\w-])min(?:-width|Width)\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?(?=\s*[;,}]|$)/gi) ?? 0;
          const minH = readDim(/(?<![\w-])min(?:-height|Height)\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?(?=\s*[;,}]|$)/gi) ?? 0;
          const badInline = [];
          if (w !== null && w < 32 && minW < 32) badInline.push(`width:${w}px`);
          if (h !== null && h < 32 && minH < 32) badInline.push(`height:${h}px`);
          if (badInline.length) {
            add(
              tagIndex,
              'small-hit-target',
              'medium',
              `Interactive <${tag}> has undersized inline dimensions (${badInline.join(', ')}). Ensure >= 32–36px desktop / >= 44px touch target.`,
            );
          }
        }
      }
    }
  }

  return findings;
}

export function scanVisual(targetDir = '.', { maxFiles = 2000 } = {}) {
  const target = path.resolve(targetDir);
  if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Not a directory: ${target}`);
  }

  const findings = [];
  const repo = {
    darkModeEnabled: false,
    hasColorTokens: false,
    hasFontSizeTokens: false,
    twPalette: createPalette(),
    overriddenTwColors: new Set(),
    hardcodedColors: new Set(),
    hardcodedFontSizes: new Set(),
    colorHotspots: new Map(),
    fontSizeHotspots: new Map(),
    darkModeCandidates: [],
  };

  const filesData = [];
  let filesScanned = 0;
  let skippedByMaxFiles = 0;
  for (const filename of sourceFiles(target)) {
    if (filesScanned >= maxFiles) {
      skippedByMaxFiles += 1;
      continue;
    }
    const relFile = path.relative(target, filename).split(path.sep).join('/');
    const ext = path.extname(filename).toLowerCase();
    const source = fs.readFileSync(filename, 'utf8');
    filesData.push({ relFile, ext, source });
    filesScanned += 1;
  }

  // Pass 1: collect :root / @theme token definitions & Tailwind v4 color overrides
  collectCssThemeOverrides(filesData, repo);

  // Pass 2: run visual hygiene checks using resolved theme tokens
  for (const { relFile, ext, source } of filesData) {
    for (const finding of scanFile(source, relFile, ext, repo)) findings.push(finding);
  }

  if (repo.darkModeEnabled) {
    for (const candidate of repo.darkModeCandidates) {
      findings.push({
        rule: 'dark-mode-gap',
        severity: 'medium',
        file: candidate.file,
        line: candidate.line,
        snippet: candidate.snippet,
        detail: candidate.detail,
      });
    }
  }

  const topFiles = (map) => [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([file, count]) => `${file} (${count})`)
    .join(', ');

  if (!repo.hasColorTokens && repo.hardcodedColors.size >= 8) {
    const sample = [...repo.hardcodedColors].slice(0, 6).join(', ');
    findings.push({
      rule: 'hardcoded-design-tokens',
      severity: 'low',
      file: '(repository)',
      line: 0,
      snippet: '',
      detail: `${repo.hardcodedColors.size} unique hardcoded hex colors (${sample}...) without centralized :root / @theme color tokens. Hotspots: ${topFiles(repo.colorHotspots)}.`,
    });
  }
  if (!repo.hasFontSizeTokens && repo.hardcodedFontSizes.size >= 6) {
    const sample = [...repo.hardcodedFontSizes].slice(0, 6).join(', ');
    findings.push({
      rule: 'hardcoded-design-tokens',
      severity: 'low',
      file: '(repository)',
      line: 0,
      snippet: '',
      detail: `${repo.hardcodedFontSizes.size} unique hardcoded pixel font sizes (${sample}...) without centralized :root / @theme type-scale tokens. Hotspots: ${topFiles(repo.fontSizeHotspots)}.`,
    });
  }

  const byRule = {};
  const bySeverity = { high: 0, medium: 0, low: 0 };
  for (const f of findings) {
    byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
    bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
  }

  return {
    target,
    filesScanned,
    skippedByMaxFiles,
    truncated: skippedByMaxFiles > 0,
    summary: {
      totalFindings: findings.length,
      bySeverity,
      byRule,
      darkModeDetected: repo.darkModeEnabled,
      truncated: skippedByMaxFiles > 0,
    },
    findings,
  };
}

function formatMarkdown(report) {
  const { target, filesScanned, skippedByMaxFiles, truncated, summary, findings } = report;
  const lines = [
    '# Visual Preflight Scan',
    '',
    `Target: ${target}`,
    `Files scanned: ${filesScanned}${truncated ? ` (TRUNCATED: ${skippedByMaxFiles} files skipped due to --max-files limit)` : ''} | Dark mode detected: ${summary.darkModeDetected ? 'yes' : 'no'}`,
    '',
    '| Rule | Findings |',
    '| :--- | ---: |',
    `| Total (high: ${summary.bySeverity.high}, medium: ${summary.bySeverity.medium}, low: ${summary.bySeverity.low}) | ${summary.totalFindings} |`,
  ];
  for (const [rule, count] of Object.entries(summary.byRule)) {
    lines.push(`| ${rule} | ${count} |`);
  }
  for (const [rule, count] of Object.entries(summary.byRule)) {
    lines.push('', `## ${rule}`);
    const list = findings.filter((item) => item.rule === rule);
    for (const item of list.slice(0, 25)) {
      const loc = item.line ? `${item.file}:${item.line}` : item.file;
      lines.push(`- [${item.severity}] \`${loc}\` — ${item.detail}`);
    }
    if (count > 25) lines.push(`- ...and ${count - 25} more.`);
  }
  return `${lines.join('\n')}\n`;
}

function parseCli(argv) {
  const opts = { target: '.', json: false, strict: false, maxFiles: 2000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--strict') opts.strict = true;
    else if (arg === '--max-files') {
      const parsed = Number(argv[i + 1]);
      if (!Number.isInteger(parsed) || parsed < 1) throw new Error('--max-files requires a positive integer');
      opts.maxFiles = parsed;
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      process.stdout.write('Usage: node scan-visual.mjs [target-dir] [--json] [--strict] [--max-files N]\n');
      return null;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      opts.target = arg;
    }
  }
  return opts;
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedDirectly()) {
  try {
    const opts = parseCli(process.argv.slice(2));
    if (opts) {
      const report = scanVisual(opts.target, { maxFiles: opts.maxFiles });
      process.stdout.write(opts.json ? `${JSON.stringify(report, null, 2)}\n` : formatMarkdown(report));
      if (opts.strict && (report.summary.bySeverity.high > 0 || report.truncated)) {
        process.exitCode = 1;
      }
    }
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 2;
  }
}
