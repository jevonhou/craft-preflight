import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createErrorCodeCheck } from './error-code-leak.mjs';
import { formatMarkdown, parseCli, resolveScope, uniqueSourceFiles } from './visual-cli.mjs';

const STYLE_EXTENSIONS = new Set(['.css', '.scss', '.sass', '.less']);
const SCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const INLINE_SCRIPT_EXTENSIONS = new Set(['.html', '.htm', '.vue', '.svelte']);
const EXTENSIONS = new Set([...STYLE_EXTENSIONS, ...SCRIPT_EXTENSIONS, ...INLINE_SCRIPT_EXTENSIONS, '.xml']);
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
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
  const palette = new Map();
  for (const [name, shades] of Object.entries(DEFAULT_TW_PALETTE)) {
    if (typeof shades === 'string') {
      palette.set(name, parseCssColor(shades));
    } else {
      for (const [shade, color] of Object.entries(shades)) palette.set(`${name}-${shade}`, parseCssColor(color));
    }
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

function stripCssComments(source, lineComments = false) {
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\b(?:url\([^)]*\)|(?:https?|ftp|file):\/\/[^\s<>"']+)/i;
  const pattern = new RegExp(tokens.source + (lineComments ? /|\/\/[^\r\n]*/.source : ''), 'gi');
  return source.replace(pattern, (token) => token.startsWith('/') ? token.replace(/[^\r\n]/g, ' ') : token);
}

function maskQuotedStrings(cssDecls) {
  return cssDecls.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g, (s) => s.replace(/[^\r\n]/g, ' '));
}

function skipQuoted(source, start, js = false, interpolation) {
  const quote = source[start];
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === quote) return i + 1;
    if (ch === '\\') i += 1;
    else if (quote === '`' && ch === '$' && source[i + 1] === '{') {
      i = scanScript(source, i + 2, true, interpolation) - 1;
    } else if (js && quote !== '`' && /[\r\n]/.test(ch)) return i;
  }
  return source.length;
}

function canStartExpression(source, end) {
  return end === 0 || /[[({,:;=!?&|>]/.test(source[end - 1])
    || /(?:^|[^\w$])(?:return|yield|throw|case|default)$/.test(source.slice(Math.max(0, end - 8), end));
}

function scanScript(source, start, inExpression, { scanJsx, onComment, onIdentifier, onClosingTag } = {}) {
  let braces = inExpression ? 1 : 0;
  let preceding = start;
  const identifier = /[$\p{ID_Continue}\u200c\u200d]+/uy;
  const regexLiteral = /\/(?:\\[^\r\n]|\[(?:\\[^\r\n]|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[a-z]*/iy;
  for (let i = start; i < source.length;) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipQuoted(source, i, true, ch === '`' ? { scanJsx, onIdentifier, onClosingTag } : undefined);
    } else if (source.startsWith('//', i) || source.startsWith('/*', i)) {
      const lineComment = source[i + 1] === '/';
      const end = lineComment ? source.indexOf('\n', i + 2) : source.indexOf('*/', i + 2);
      const next = end === -1 ? source.length : end + (lineComment ? 1 : 2);
      onComment?.(i, next);
      i = next;
      continue;
    } else if (/\s/.test(ch)) {
      i += 1;
      continue;
    } else {
      if (onIdentifier) {
        identifier.lastIndex = i;
        if (identifier.test(source)) {
          onIdentifier(i, preceding);
          i = preceding = identifier.lastIndex;
          continue;
        }
      }
      if (ch === '<' && source[i + 1] === '/') onClosingTag?.(i);
      if (ch === '<' && scanJsx && (preceding === start || canStartExpression(source, preceding))) {
        const end = scanJsx(i);
        if (end > i) { i = preceding = end; continue; }
      }
      if (ch === '/' && (preceding === start || canStartExpression(source, preceding))) {
        regexLiteral.lastIndex = i;
        if (regexLiteral.test(source)) { i = preceding = regexLiteral.lastIndex; continue; }
      }
      if (inExpression && ch === '{') braces += 1;
      if (inExpression && ch === '}' && --braces === 0) return i + 1;
      i += 1;
    }
    preceding = i;
  }
  return source.length;
}

function stripScriptComments(source) {
  const parts = [];
  let offset = 0;
  scanScript(source, 0, false, {
    onComment(start, end) {
      parts.push(source.slice(offset, start), source.slice(start, end).replace(/[^\r\n]/g, ' '));
      offset = end;
    },
  });
  return offset ? parts.join('') + source.slice(offset) : source;
}

function readTag(source, start, jsx, ext, scriptOptions) {
  const header = /<(\/?)([a-z][\w:.-]*)?(?=[\s/>])/iy;
  header.lastIndex = start;
  const match = header.exec(source);
  if (!match || (!match[2] && source[header.lastIndex] !== '>')) return null;
  const isComponent = jsx && /^[A-Z]/.test(match[2] ?? '');
  const name = match[2]?.toLowerCase() ?? '';
  const attrs = new Map();
  const expressions = [];
  const scriptAttrs = jsx || ext === '.svelte';
  const attrName = jsx ? /[a-z_$][\w$:.-]*/iy : /[^\s=/<>{}'"]+/y;
  let i = header.lastIndex;
  while (i < source.length) {
    if (source[i] === '>' || source.startsWith('/>', i)) {
      const selfClosing = source[i] === '/';
      return { name, isComponent, attrs, expressions, start, end: i + (selfClosing ? 2 : 1), closing: Boolean(match[1]), selfClosing };
    }
    if (/\s/.test(source[i])) { i += 1; continue; }
    if (match[1]) return null;
    if (scriptAttrs && source[i] === '{') {
      const end = scanScript(source, i + 1, true, scriptOptions);
      expressions.push(source.slice(i + 1, end - 1).trim());
      i = end;
      continue;
    }
    attrName.lastIndex = i;
    const attr = attrName.exec(source);
    if (!attr) return null;
    i = attrName.lastIndex;
    while (/\s/.test(source[i] ?? '')) i += 1;
    let value = '';
    let kind = 'literal';
    if (source[i] === '=') {
      i += 1;
      while (/\s/.test(source[i] ?? '')) i += 1;
      const quote = source[i];
      if (quote === '"' || quote === "'") {
        const end = scriptAttrs ? skipQuoted(source, i) : source.indexOf(quote, i + 1) + 1;
        if (end <= i + 1) return null;
        value = source.slice(i + 1, end - 1);
        i = end;
      } else if (scriptAttrs && quote === '{') {
        const end = scanScript(source, i + 1, true, scriptOptions);
        value = source.slice(i + 1, end - 1).trim();
        kind = 'expression';
        i = end;
      } else if (!jsx) {
        const unquoted = /[^\s<>]+/y;
        unquoted.lastIndex = i;
        value = unquoted.exec(source)?.[0] ?? '';
        i += value.length;
      } else {
        return null;
      }
    }
    attrs.set(attr[0].toLowerCase(), { value, kind });
  }
  return null;
}

function readMarkup(source, ext) {
  const tags = [];
  const cssChunks = [];
  const errorCodes = createErrorCodeCheck(source, ext, skipQuoted);
  const { onIdentifier } = errorCodes;
  const attributeScript = { scanJsx: scanAttributeJsx, onIdentifier };
  // Distinguish JSX from TypeScript assertions using end tags outside strings and comments.
  const tsClosingTags = ext === '.ts' ? new Map() : null;
  if (tsClosingTags && source.includes('</')) {
    scanScript(source, 0, false, {
      onClosingTag(index) {
        const tag = readTag(source, index, true, ext);
        if (tag) tsClosingTags.set(tag.name, index);
      },
    });
  }

  function makeContext(start) {
    const text = [];
    let textEnd = start;
    const opened = new Map();
    const visible = { start, text: '' };
    return {
      opened,
      visible,
      addText(from, to) {
        text.push(' '.repeat(from - textEnd), source.slice(from, to));
        textEnd = to;
      },
      finish() { visible.text = text.join(''); },
    };
  }

  function scanAttributeJsx(start) {
    // Attribute JSX has its own visible text, separate from the enclosing element's children.
    const context = makeContext(start);
    const end = scanElements(start, true, context);
    context.finish();
    return end;
  }

  function scanElements(start, jsx, context) {
    const { opened, visible } = context;
    const childScript = jsx ? { scanJsx: (index) => scanElements(index, true, context), onIdentifier } : undefined;
    let depth = 0;
    for (let i = start; i < source.length;) {
      if (source.startsWith('<!--', i)) {
        const end = source.indexOf('-->', i + 4);
        i = end < 0 ? source.length : end + 3;
      } else if (source[i] === '<') {
        const tag = readTag(source, i, jsx, ext, jsx ? attributeScript : undefined);
        if (!tag) {
          if (jsx && i === start) return start;
          i += 1;
          continue;
        }
        if (tsClosingTags && i === start && (tsClosingTags.get(tag.name) ?? -1) < tag.end) return start;
        // A constrained TSX arrow such as <T extends object>(x: T) => ... is still script.
        if (ext === '.tsx' && i === start && tag.attrs.has('extends') && /^\s*\(/.test(source.slice(tag.end))) return start;
        i = tag.end;
        if (!jsx && !tag.closing && !tag.selfClosing && /^(?:script|style|textarea|title)$/.test(tag.name)) {
          const endTag = new RegExp(`</${tag.name}\\s*>`, 'gi');
          endTag.lastIndex = i;
          const end = endTag.exec(source);
          if (tag.name === 'script' && INLINE_SCRIPT_EXTENSIONS.has(ext)) {
            const offset = i;
            scanScript(source.slice(offset, end?.index), 0, false, {
              onIdentifier: (index, preceding) => onIdentifier(offset + index, offset + preceding),
            });
          } else if (tag.name === 'style') {
            const lang = tag.attrs.get('lang')?.value;
            const scoped = (ext === '.vue' && tag.attrs.has('scoped')) || ext === '.svelte' || ext === '.html' || ext === '.htm';
            cssChunks.push({ body: stripCssComments(source.slice(i, end?.index), /^(?:scss|sass|less)$/i.test(lang)), offset: i, scoped });
          }
          i = end ? endTag.lastIndex : source.length;
          continue;
        }
        errorCodes.onTag(tag);
        if (tag.closing) {
          const open = opened.get(tag.name)?.pop();
          if (open) open.bodyEnd = tag.start;
          depth -= 1;
        } else {
          tag.visible = visible;
          tags.push(tag);
          if (!tag.selfClosing && (jsx || !VOID_TAGS.has(tag.name))) {
            if (!opened.has(tag.name)) opened.set(tag.name, []);
            opened.get(tag.name).push(tag);
            depth += 1;
          }
        }
        if (jsx && depth <= 0) return i;
      } else if (source[i] === '{' && (jsx || ext === '.svelte' || (ext === '.vue' && source[i + 1] === '{'))) {
        if (jsx) errorCodes.onChildExpression(i + 1);
        i = scanScript(source, i + 1, true, childScript);
      } else {
        const textStart = i;
        i += 1;
        while (i < source.length && source[i] !== '<' && source[i] !== '{') i += 1;
        context.addText(textStart, i);
        errorCodes.onText(textStart, i);
      }
    }
    return source.length;
  }

  const context = makeContext(0);
  if (SCRIPT_EXTENSIONS.has(ext)) {
    const scanJsx = tsClosingTags?.size === 0 ? undefined : (start) => scanElements(start, true, context);
    scanScript(source, 0, false, { scanJsx, onIdentifier });
  } else {
    scanElements(0, false, context);
  }
  context.finish();
  tags.sort((a, b) => a.start - b.start);
  return { tags, cssChunks, errorCodeFindings: errorCodes.findings };
}

// Retain only the direct spans owned by each block, with their original offsets.
function extractCssBlocksLinear(css) {
  const blocks = [];
  let segStart = 0;
  let parens = 0;
  const stack = [];

  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      i = skipQuoted(css, i) - 1;
      continue;
    }
    if (ch === '\\') { i += 1; continue; }
    if (ch === '(') parens += 1;
    if (ch === ')') parens = Math.max(0, parens - 1);
    if (parens) continue;
    if (ch === ';') {
      segStart = i + 1;
      continue;
    }
    if (ch === '{') {
      const selector = css.slice(segStart, i).trim();
      const parent = stack.at(-1);
      if (parent && segStart > parent.declStart) parent.spans.push([parent.declStart, segStart]);
      const unconditional = !parent || (parent.unconditional && /^@layer(?:\s|$)/i.test(parent.selector));
      stack.push({ selector, unconditional, declStart: i + 1, spans: [] });
      segStart = i + 1;
      continue;
    }
    if (ch === '}') {
      const top = stack.pop();
      if (top) {
        if (i > top.declStart) top.spans.push([top.declStart, i]);
        blocks.push(top);
      }
      const parent = stack.at(-1);
      if (parent) parent.declStart = i + 1;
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

function* splitTopLevel(body, separator) {
  let start = 0;
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipQuoted(body, i) - 1;
    } else if (ch === '\\') {
      i += 1;
    } else if ('([{'.includes(ch)) {
      depth += 1;
    } else if (')]}'.includes(ch)) {
      depth -= 1;
    } else if (depth === 0 && (ch === separator || (separator === ' ' && /\s/.test(ch)))) {
      yield { text: body.slice(start, i), offset: start };
      start = i + 1;
    }
  }
  yield { text: body.slice(start), offset: start };
}

function readDeclarations(body, offset, isObject = false) {
  const declarations = [];
  const code = isObject ? stripScriptComments(body) : body;
  for (const part of splitTopLevel(code, isObject ? ',' : ';')) {
    const match = /^\s*(?:(--[\w-]+\*|[\w-]+)|"([\w-]+)"|'([\w-]+)')\s*:\s*([\s\S]*?)\s*$/.exec(part.text);
    if (!match || (!isObject && !match[1])) continue;
    const key = match[1] ?? match[2] ?? match[3];
    const value = match[4];
    const literal = isObject ? readStringLiteral(value) : null;
    const name = key.startsWith('--') ? key : isObject
      ? key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)
      : key.toLowerCase();
    const decl = {
      name,
      value: literal ?? value,
      isString: literal !== null,
      isNumber: isObject && /^\d*\.?\d+$/.test(value),
      index: offset + part.offset + part.text.search(/\S/),
    };
    declarations.push(decl);
    if (name === 'font') {
      const font = readFontShorthand(removeImportant(decl.value));
      if (!font) continue;
      const priority = removeImportant(decl.value) === decl.value ? '' : ' !important';
      declarations.push(
        { ...decl, name: 'font-size', value: font.size + priority, isNumber: false },
        { ...decl, name: 'font-weight', value: font.weight + priority, isNumber: false },
      );
    }
  }
  return declarations;
}

function readStringLiteral(value) {
  if (!value || !['"', "'", '`'].includes(value[0]) || skipQuoted(value, 0) !== value.length || value.at(-1) !== value[0]) {
    return null;
  }
  if (value.startsWith('`') && value.includes('${')) return null;
  return value.slice(1, -1);
}

// !important wins over normal declarations. Within each tier the last declaration wins.
function pickWinningDecl(declarations, ...names) {
  let lastNormal = null;
  let lastImportant = null;
  for (const decl of declarations) {
    if (!names.includes(decl.name)) continue;
    if (/!\s*important\s*$/i.test(decl.value)) lastImportant = decl;
    else lastNormal = decl;
  }
  return lastImportant ?? lastNormal;
}

function removeImportant(value = '') {
  return value.replace(/!\s*important\s*$/i, '').trim();
}

function readFontShorthand(raw) {
  if (/^(?:inherit|initial|unset|revert(?:-layer)?|caption|icon|menu|message-box|small-caption|status-bar|var\([\s\S]+\))$/i.test(raw)) {
    return { size: raw, weight: raw };
  }
  const sizeToken = /^(?:0|\d*\.?\d+(?:[a-z]+|%)|xx?-small|small|medium|large|x{1,3}-large|smaller|larger|(?:calc|min|max|clamp)\([\s\S]*\))(?=\/|$)/i;
  let weight = 'normal';
  for (const { text, offset } of splitTopLevel(raw, ' ')) {
    if (!text) continue;
    const size = sizeToken.exec(text)?.[0];
    if (size) {
      let family = raw.slice(offset + size.length).trimStart();
      if (family.startsWith('/')) {
        const afterSlash = family.slice(1).trimStart();
        const lineHeight = splitTopLevel(afterSlash, ' ').next().value.text;
        family = afterSlash.slice(lineHeight.length).trimStart();
      }
      return /^["'\p{L}_-]/u.test(family) ? { size, weight } : null;
    }
    if (/^(?:bold|bolder|lighter|\d{1,4}(?:\.\d+)?)$/i.test(text)) weight = text;
    else if (!/^(?:normal|italic|oblique|small-caps|(?:ultra-|extra-|semi-)?(?:condensed|expanded))$/i.test(text)) return null;
  }
  return null;
}

function contrastThreshold(fontSize, fontWeight) {
  const size = removeImportant(fontSize?.value);
  const match = /^(\d*\.?\d+)(px|rem|em|pt)$/i.exec(size);
  let px = fontSize?.isNumber ? Number(size) : null;
  if (match) {
    const units = { px: 1, rem: 16, em: 16, pt: 4 / 3 };
    px = Number(match[1]) * units[match[2].toLowerCase()];
  }
  const weight = removeImportant(fontWeight?.value);
  const bold = /^bold$/i.test(weight) || (/^\d+(?:\.\d+)?$/.test(weight) && Number(weight) >= 700 && Number(weight) <= 1000);
  return px !== null && (px >= 24 || (px >= 18.66 && bold)) ? 3 : 4.5;
}

function extractCssBackgroundColor(raw) {
  if (!raw) return null;
  for (const { text } of splitTopLevel(removeImportant(raw), ' ')) {
    const rgb = parseCssColor(text);
    if (rgb) return { raw: text, rgb };
  }
  return null;
}

function pickContrastColor(declarations, ...names) {
  const candidates = [];
  for (const decl of declarations) {
    if (!names.includes(decl.name)) continue;
    const raw = removeImportant(decl.value);
    const rgb = parseCssColor(raw);
    const shorthand = decl.name === 'background';
    const color = rgb ? { raw, rgb } : shorthand ? extractCssBackgroundColor(raw) : null;
    // Valid values whose color depends on the browser still win the cascade.
    const unresolved = /^(?:inherit|initial|unset|revert(?:-layer)?|transparent|currentcolor|rebeccapurple|#[\da-f]{4}|#[\da-f]{8}|(?:var|rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\([\s\S]+\))$/i.test(raw)
      || (shorthand && /^(?:none\b|(?:url|(?:repeating-)?(?:linear|radial|conic)-gradient)\()/i.test(raw));
    if (color || unresolved) candidates.push({ ...decl, color });
  }
  return pickWinningDecl(candidates, ...names);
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
  } else if (palette.has(colorPart)) {
    rgb = palette.get(colorPart);
  } else return null;
  return { rgb, alpha };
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
  if (!token.startsWith('dark:')) return false;
  const utility = stripTailwindImportant(token.slice(5));
  if (!utility.startsWith(`${kind}-`)) return false;
  const rest = utility.slice(kind.length + 1).split('/')[0];
  if (!rest) return false;
  if (kind === 'bg' && NON_COLOR_BG.has(rest)) return false;
  if (kind === 'text' && (NON_COLOR_TEXT.has(rest) || tailwindFontSize(utility) !== null)) return false;
  if (kind === 'border' && (NON_COLOR_BORDER.has(rest) || /^[trblxyse]-\d+$/.test(rest))) return false;
  return true;
}

function stripTailwindImportant(token) {
  return token.replace(/^!|!$/g, '');
}

function tailwindFontSize(token) {
  const match = /^text-(xs|sm|base|lg|xl|[2-9]xl|\[(?:(?:length|size):)?\d*\.?\d+[a-z%]+\])(?:\/.+)?$/.exec(token);
  if (!match) return null;
  const name = match[1];
  if (name.startsWith('[')) return name.slice(1, -1).replace(/^(?:length|size):/, '');
  if (/^[2-9]xl$/.test(name)) return '24px';
  return { xs: '12px', sm: '14px', base: '16px', lg: '18px', xl: '20px' }[name];
}

function tailwindTypography(tokens) {
  const declarations = [];
  for (const token of tokens) {
    const utility = stripTailwindImportant(token);
    const priority = utility === token ? '' : ' !important';
    const size = tailwindFontSize(utility);
    if (size !== null) declarations.push({ name: 'font-size', value: size + priority });
    const match = /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[[1-9]00\])$/.exec(utility);
    if (match) {
      const name = match[1];
      const weight = /^(?:bold|extrabold|black)$/.test(name) ? 'bold' : name.replace(/^\[|\]$/g, '');
      declarations.push({ name: 'font-weight', value: weight + priority });
    }
  }
  return {
    size: pickWinningDecl(declarations, 'font-size'),
    weight: pickWinningDecl(declarations, 'font-weight'),
  };
}

function extractClassTokens(attrs) {
  const attr = attrs.get('class') ?? attrs.get('classname');
  if (!attr) return [];
  const direct = attr.kind === 'literal' ? attr.value : readStringLiteral(attr.value);
  if (direct !== null) return direct.split(/\s+/).filter(Boolean);
  const helper = /^(?:cn|clsx|cx|twMerge|classNames)\s*\(([\s\S]*)\)$/.exec(attr.value);
  if (!helper) return [];
  return [...splitTopLevel(helper[1], ',')]
    .flatMap(({ text }) => (readStringLiteral(text.trim()) ?? '').split(/\s+/).filter(Boolean));
}

function extractEmojis(text) {
  const sequences = /\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?/gu;
  const matches = text.match(sequences) ?? [];
  return [...new Set(matches.filter((ch) => !ch.includes('\uFE0E') && !/^[©®™]$/.test(ch)))];
}

function resolveThemeColor(value, variables, seen) {
  const raw = removeImportant(value);
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/i.exec(raw);
  if (!ref) return parseCssColor(raw);
  const [, name, fallback] = ref;
  if (seen.has(name)) return null;
  if (!variables.has(name)) return fallback ? resolveThemeColor(fallback, variables, seen) : null;
  seen.add(name);
  return resolveThemeColor(variables.get(name).value, variables, seen);
}

function collectCssThemeOverrides(filesData, repo) {
  const theme = new Map();
  const root = new Map();
  const resetNamespaces = new Set();
  for (const file of filesData) {
    const allowGlobal = file.ext !== '.html' && file.ext !== '.htm';
    for (const { selector, unconditional, spans, declarations, scoped } of file.cssBlocks) {
      const hasStyling = declarations.length > 0
        || spans.some(({ body }) => /(?:^|[;{}])\s*@apply\s+[^;{}]+/i.test(maskQuotedStrings(body)));
      if (hasStyling && unconditional && !selector.startsWith('@')) {
        for (const { text: rawPart } of splitTopLevel(selector, ',')) {
          const trimmed = rawPart.trim();
          const globalWrap = allowGlobal ? /^:global\(\s*([\s\S]+?)\s*\)$/.exec(trimmed) : null;
          const part = globalWrap ? globalWrap[1].trim() : trimmed;
          const match = /^(div|p|\*)?\[\s*role\s*=\s*(?:(["'])(status|alert)\2|(status|alert))(?:\s+([is]))?\s*\]$/i.exec(part);
          if (!match) continue;
          const rawRoleVal = match[3] ?? match[4];
          const flag = match[5]?.toLowerCase();
          if (flag !== 'i' && rawRoleVal !== rawRoleVal.toLowerCase()) continue;
          const tagKey = (match[1] ?? '*').toLowerCase();
          const roleKey = rawRoleVal.toLowerCase();
          const targetRoles = scoped && !globalWrap ? file.styledRoles : repo.styledRoles;
          targetRoles.add(`${tagKey}:${roleKey}`);
        }
      }
      const isTheme = /^@theme\b/i.test(selector);
      if (!/^@theme\b|:root\b|\[data-theme/i.test(selector)) continue;
      const isGlobal = isTheme || /(?:^|,)\s*:root\s*(?:,|$)/i.test(selector);
      for (const decl of declarations) {
        const { name } = decl;
        if (/^--(?:color|surface|bg|ink|fg|border|accent|text-color)(?:-|$)/i.test(name)) repo.hasColorTokens = true;
        if (/^--(?:font-size|text-size|type-scale|fs|text)-/i.test(name) && !/^--text-color\b/i.test(name)) {
          repo.hasFontSizeTokens = true;
        }
        if (!isGlobal || !name.startsWith('--')) continue;
        const reset = isTheme && /^--color-([a-z0-9-]*)\*$/i.exec(name);
        if (reset) {
          if (removeImportant(decl.value).toLowerCase() !== 'initial') continue;
          resetNamespaces.add(reset[1]);
          const prefix = name.slice(0, -1);
          for (const key of theme.keys()) {
            if (key.startsWith(prefix)) theme.delete(key);
          }
        } else {
          const target = isTheme ? theme : root;
          const previous = target.get(name);
          target.set(name, previous ? pickWinningDecl([previous, decl], name) : decl);
        }
      }
    }
  }
  const resetPrefixes = [...resetNamespaces];
  for (const token of repo.twPalette.keys()) {
    if (resetPrefixes.some((prefix) => token.startsWith(prefix))) {
      repo.twPalette.set(token, null);
      repo.overriddenTwColors.add(`text-${token}`);
    }
  }

  // Explicit :root custom properties override Tailwind's generated theme defaults.
  const variables = new Map([...theme, ...root]);
  for (const [name, decl] of variables) {
    if (!/^--color-[a-z][a-z0-9-]*$/.test(name)) continue;
    const token = name.slice('--color-'.length);
    repo.twPalette.set(token, resolveThemeColor(decl.value, variables, new Set([decl.name])));
    repo.overriddenTwColors.add(`text-${token}`);
  }
}

function prepareFile(source, ext) {
  const { tags, cssChunks, errorCodeFindings = [] } = STYLE_EXTENSIONS.has(ext)
    ? { tags: [], cssChunks: [{ body: stripCssComments(source, ext !== '.css'), offset: 0, scoped: false }] }
    : readMarkup(source, ext);
  const cssBlocks = cssChunks.flatMap(({ body, offset, scoped = false }) => extractCssBlocksLinear(body).map((block) => {
    const spans = block.spans.map(([start, end]) => ({ body: body.slice(start, end), offset: offset + start }));
    return {
      selector: block.selector,
      unconditional: block.unconditional,
      scoped,
      spans,
      declarations: spans.flatMap((span) => readDeclarations(span.body, span.offset)),
    };
  }));
  return { tags, cssBlocks, errorCodeFindings, styledRoles: new Set() };
}

function scanFile({ source, relFile, ext, cssBlocks, tags, errorCodeFindings, styledRoles }, repo) {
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

  for (const { index, rule, severity, detail } of errorCodeFindings) add(index, rule, severity, detail);

  for (const { selector, spans, declarations } of cssBlocks) {
    const isTokenBlock = /^@theme\b|:root\b|\[data-theme/i.test(selector);
    const isDarkSelector = /\.dark\b|\[data-theme\s*=\s*["']?dark["']?\]/i.test(selector);
    if (isDarkSelector || /\bprefers-color-scheme\s*:\s*dark\b/i.test(selector)) repo.darkModeEnabled = true;

    if (!isTokenBlock) {
      for (const { body } of spans) {
        const decls = maskQuotedStrings(body);
        for (const hex of decls.matchAll(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi)) {
          repo.hardcodedColors.add(hex[0].toLowerCase());
          repo.colorHotspots.set(relFile, (repo.colorHotspots.get(relFile) ?? 0) + 1);
        }
        for (const size of decls.matchAll(/(?<![\w-])font-size\s*:\s*(\d+(?:\.\d+)?px)/gi)) {
          repo.hardcodedFontSizes.add(size[1].toLowerCase());
          repo.fontSizeHotspots.set(relFile, (repo.fontSizeHotspots.get(relFile) ?? 0) + 1);
        }
      }
    }

    const color = pickContrastColor(declarations, 'color');
    const fgRaw = color?.color?.raw;
    const fgRgb = color?.color?.rgb;
    const background = pickContrastColor(declarations, 'background', 'background-color');
    const bg = background?.color;

    if (fgRgb && bg?.rgb) {
      const threshold = contrastThreshold(pickWinningDecl(declarations, 'font-size'), pickWinningDecl(declarations, 'font-weight'));
      const ratio = contrastRatio(fgRgb, bg.rgb);
      if (ratio < threshold) {
        add(
          color.index,
          'low-contrast-text',
          'high',
          `Contrast ${ratio.toFixed(2)}:1 (< ${threshold}:1 WCAG AA) between color "${fgRaw}" and background "${bg.raw}".`,
        );
      }
    } else if (fgRgb && !background && !isDarkSelector && !isTokenBlock) {
      const ratioOnWhite = contrastRatio(fgRgb, [255, 255, 255]);
      const [r, g, b] = fgRgb;
      const isNearGray = Math.max(r, g, b) - Math.min(r, g, b) <= 18;
      if (isNearGray && ratioOnWhite < 2.6 && ratioOnWhite > 1.15) {
        add(
          color.index,
          'low-contrast-text',
          'medium',
          `Washed-out gray text color "${fgRaw}" (${ratioOnWhite.toFixed(2)}:1 on white). Verify actual surface contrast meets >= 4.5:1.`,
        );
      }
    }
  }

  if (tags.length) {
    for (const { name: tag, isComponent, attrs, expressions, start: tagIndex, end, bodyEnd, visible } of tags) {
      if (attrs.get('data-theme')?.value === 'dark') repo.darkModeEnabled = true;

      if (tag === 'img') {
        const bound = ext === '.vue' ? attrs.get(':alt') ?? attrs.get('v-bind:alt') : undefined;
        const alt = bound ?? attrs.get('alt');
        const isEmptyBinding = (value) => /^(?:undefined|null|false)$/.test(stripScriptComments(value).trim());
        if (alt) {
          if ((bound || alt.kind === 'expression') && isEmptyBinding(alt.value)) {
            add(tagIndex, 'img-missing-alt', 'high', '<img> sets alt to undefined, null, or false (use descriptive text, or alt="" if purely decorative).');
          }
        } else if (!(ext === '.svelte' && expressions.includes('alt'))) {
          const spreads = expressions.filter((expr) => expr.startsWith('...'));
          const inline = spreads.map((expr) => /^\.\.\.\s*\{([\s\S]*)\}$/.exec(expr)).find(Boolean);
          if (inline) {
            const property = pickWinningDecl(readDeclarations(inline[1], 0, true), 'alt');
            if (!property || (!property.isString && isEmptyBinding(property.value))) {
              add(tagIndex, 'img-missing-alt', 'high', '<img> spreads an inline object missing a valid alt property.');
            }
          } else if (!spreads.length) {
            add(tagIndex, 'img-missing-alt', 'high', '<img> is missing an alt attribute (use descriptive text, or alt="" if purely decorative).');
          }
        }
      }

      if ((tag === 'div' || tag === 'p') && !isComponent) {
        const readStaticString = (attr, bound) => {
          if (!attr) return '';
          if (bound || attr.kind === 'expression') {
            const clean = stripScriptComments(attr.value).trim();
            const literal = /^(['"])([^'"]*)\1$|^`([^`$]*)`$/.exec(clean);
            return literal ? (literal[2] ?? literal[3]) : '';
          }
          return attr.value;
        };
        const boundRole = ext === '.vue' ? attrs.get(':role') ?? attrs.get('v-bind:role') : undefined;
        const rawRole = readStaticString(boundRole ?? attrs.get('role'), Boolean(boundRole));
        const role = rawRole.trim().toLowerCase();
        const hasStyledRole = (set) => rawRole.toLowerCase() === role && (set.has(`*:${role}`) || set.has(`${tag}:${role}`));
        if ((role === 'status' || role === 'alert') && !hasStyledRole(repo.styledRoles) && !hasStyledRole(styledRoles)) {
          let hasBody = false;
          if (bodyEnd !== undefined) {
            const rawBody = source.slice(end, bodyEnd).replace(/<!--[\s\S]*?-->/g, '');
            const cleanedBody = rawBody.replace(/\{([^{}]*)\}/g, (_, inner) => stripScriptComments(inner).trim());
            hasBody = cleanedBody.trim().length > 0;
          }
          if (hasBody) {
            const hasStyleHook = [...attrs.keys()].some((name) => {
              const baseName = ext === '.vue' ? name.replace(/^(?:v-bind:|:)/i, '') : name;
              return /^(?:class|classname|style|sx|css|id|v-bind)$|^data-|^class:|^style:/i.test(baseName);
            });
            const hasSpread = expressions.some((expr) => expr.startsWith('...'));
            const hasSvelteStyleShorthand = ext === '.svelte' && expressions.some((expr) => /^(?:style|class|id)$/.test(expr.trim()));
            const boundHidden = ext === '.vue' ? attrs.get(':hidden') ?? attrs.get('v-bind:hidden') : undefined;
            const hiddenAttr = boundHidden ?? attrs.get('hidden');
            const isHidden = Boolean(hiddenAttr) && (
              boundHidden || hiddenAttr.kind === 'expression'
                ? /^(?:true|['"]true['"]|['"]hidden['"]|['"]until-found['"])$/i.test(stripScriptComments(hiddenAttr.value).trim())
                : true
            );
            const boundAriaHidden = ext === '.vue' ? attrs.get(':aria-hidden') ?? attrs.get('v-bind:aria-hidden') : undefined;
            const ariaHiddenAttr = boundAriaHidden ?? attrs.get('aria-hidden');
            const isAriaHidden = Boolean(ariaHiddenAttr) && (
              boundAriaHidden || ariaHiddenAttr.kind === 'expression'
                ? /^(?:true|['"]true['"])$/i.test(stripScriptComments(ariaHiddenAttr.value).trim())
                : ariaHiddenAttr.value.trim().toLowerCase() === 'true'
            );
            if (!hasStyleHook && !hasSpread && !hasSvelteStyleShorthand && !isHidden && !isAriaHidden) {
              add(
                tagIndex,
                'unstyled-status-region',
                'low',
                `Bare <${tag} role="${role}"> has no styling attributes or matching [role="${role}"] CSS rule. Verify layout, contrast, and container clipping when triggered live.`,
              );
            }
          }
        }
      }

      const tokens = extractClassTokens(attrs);
      const isUiTag = /^(?:button|a|h[1-6]|label|summary|option|th|dt)$/.test(tag);
      const chromeAttrs = ['id', 'role', 'data-slot'].map((name) => attrs.get(name)?.value ?? '');
      const isChrome = /^(?:span|div)$/.test(tag)
        && [...tokens, ...chromeAttrs].some((value) => /\b(?:icon|badge|chip|tag|tab|nav|pill|btn|menu)\b/i.test(value));
      if (bodyEnd !== undefined && ((isUiTag && bodyEnd - end <= 260) || (isChrome && bodyEnd - end <= 80))) {
        const emojis = extractEmojis(visible.text.slice(end - visible.start, bodyEnd - visible.start));
        if (emojis.length) {
          const sample = emojis.slice(0, 3).join(' ');
          const detail = isUiTag
            ? `Emoji (${sample}) used inside <${tag}> UI element. Replace with a consistent SVG/icon-library glyph.`
            : `Emoji (${sample}) used in UI chrome <${tag}>. Use a formal SVG icon instead.`;
          add(tagIndex, 'emoji-as-ui-icon', 'medium', detail);
        }
      }

      const isInteractive = tag === 'button' || tag === 'a' || attrs.get('role')?.value === 'button';
      if (tokens.length) {
        if (tokens.some((token) => /\bdark:/.test(token))) repo.darkModeEnabled = true;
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

        const isBaseToken = (token) => !/^[^[]*:/.test(token);
        const baseTokens = tokens.filter(isBaseToken);
        const darkTokens = tokens.filter((token) => token.startsWith('dark:')).map((token) => token.slice(5)).filter(isBaseToken);
        const baseType = tailwindTypography(baseTokens);
        const threshold = contrastThreshold(baseType.size, baseType.weight);

        const pickColors = (list) => {
          let fg = null;
          let bg = null;
          for (const t of list) {
            const maybeFg = parseTailwindColorWithAlpha(t, 'text-', repo.twPalette);
            if (maybeFg) fg = { token: t, ...maybeFg };
            const maybeBg = parseTailwindColorWithAlpha(t, 'bg-', repo.twPalette);
            if (maybeBg) bg = { token: t, ...maybeBg };
          }
          return { fg, bg };
        };

        const baseColors = pickColors(baseTokens);
        if (baseColors.fg?.rgb && baseColors.bg?.rgb && baseColors.bg.alpha === 1) {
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
        } else if (baseColors.fg?.rgb && WASHED_OUT_TW_TEXT.has(baseColors.fg.token) && !baseColors.bg && !repo.overriddenTwColors.has(baseColors.fg.token)) {
          add(
            tagIndex,
            'low-contrast-text',
            'medium',
            `Washed-out text utility "${baseColors.fg.token}" may fail contrast on light surfaces. Confirm >= 4.5:1 or darken to 500/600+.`,
          );
        }

        if (darkTokens.length) {
          const darkColors = pickColors(darkTokens);
          const darkType = tailwindTypography([...baseTokens, ...darkTokens]);
          const darkThreshold = contrastThreshold(darkType.size, darkType.weight);
          const dFg = darkColors.fg ?? baseColors.fg;
          const dBg = darkColors.bg ?? baseColors.bg;
          if (dFg?.rgb && dBg?.rgb && dBg.alpha === 1 && (darkColors.fg || darkColors.bg || darkThreshold !== threshold)) {
            const effectiveDarkFg = compositeOver(dFg.rgb, dFg.alpha, dBg.rgb);
            const ratio = contrastRatio(effectiveDarkFg, dBg.rgb);
            if (ratio < darkThreshold) {
              add(
                tagIndex,
                'low-contrast-text',
                'high',
                `Dark-mode contrast ${ratio.toFixed(2)}:1 (< ${darkThreshold}:1 WCAG AA) between "${darkColors.fg ? `dark:${dFg.token}` : dFg.token}" and "${darkColors.bg ? `dark:${dBg.token}` : dBg.token}".`,
              );
            }
          }
        }

        if (isInteractive) {
          let wPx = null;
          let hPx = null;
          let minWPx = 0;
          let minHPx = 0;
          const padding = new Map();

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
            if ((m = /^p([xytrblse]?)-(.+)$/.exec(t))) {
              const px = twSpacingToPx(m[2]);
              if (px !== null) padding.set(m[1], px);
            }
          }

          const contentBox = baseTokens.lastIndexOf('box-content') > baseTokens.lastIndexOf('box-border');
          const pad = (side, axis, logical) => padding.get(side) ?? padding.get(logical) ?? padding.get(axis) ?? padding.get('') ?? 0;
          const padX = pad('l', 'x', 's') + pad('r', 'x', 'e');
          const padY = pad('t', 'y') + pad('b', 'y');
          const renderedSize = (size, min, pad) => contentBox ? Math.max(size, min) + pad : Math.max(size, min, pad);
          const badAxes = [];
          for (const [axis, declared, min, pad] of [['width', wPx, minWPx, padX], ['height', hPx, minHPx, padY]]) {
            if (declared === null) continue;
            const rendered = renderedSize(declared, min, pad);
            if (rendered < 32) badAxes.push(`${axis}:${rendered}px`);
          }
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

      // Inspect style="...", React style={{...}} and MUI sx={{...}}.
      const style = attrs.get('style') ?? attrs.get('sx');
      const isObject = style?.kind === 'expression';
      const object = isObject ? /^\{([\s\S]*)\}$/.exec(style.value) : null;
      const styleBody = isObject ? object?.[1] : style?.value;
      if (styleBody) {
        const body = isObject ? styleBody : stripCssComments(styleBody);
        const declarations = readDeclarations(body, 0, isObject);
        const fg = pickContrastColor(declarations, 'color')?.color;
        const bg = pickContrastColor(declarations, 'background', 'background-color', 'bgcolor')?.color;
        if (fg && bg) {
          const threshold = contrastThreshold(pickWinningDecl(declarations, 'font-size'), pickWinningDecl(declarations, 'font-weight'));
          const ratio = contrastRatio(fg.rgb, bg.rgb);
          if (ratio < threshold) {
            add(
              tagIndex,
              'low-contrast-text',
              'high',
              `Inline style contrast ${ratio.toFixed(2)}:1 (< ${threshold}:1 WCAG AA) between "${fg.raw}" and "${bg.raw}".`,
            );
          }
        }

        if (isInteractive) {
          const badInline = [];
          for (const name of ['width', 'height']) {
            const dimension = pickWinningDecl(declarations, name);
            const minimum = pickWinningDecl(declarations, `min-${name}`);
            const size = (decl) => {
              const value = removeImportant(decl?.value);
              return decl?.isNumber || value === '0' ? Number(value) : parsePx(value);
            };
            const px = size(dimension);
            if (px !== null && px < 32 && (size(minimum) ?? 0) < 32) badInline.push(`${name}:${px}px`);
          }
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

export function scanVisual(targetDirs = '.', { maxFiles = 2000 } = {}) {
  const { targets, inputs, base } = resolveScope(targetDirs);

  const findings = [];
  const repo = {
    darkModeEnabled: false,
    hasColorTokens: false,
    hasFontSizeTokens: false,
    twPalette: createPalette(),
    overriddenTwColors: new Set(),
    styledRoles: new Set(),
    hardcodedColors: new Set(),
    hardcodedFontSizes: new Set(),
    colorHotspots: new Map(),
    fontSizeHotspots: new Map(),
    darkModeCandidates: [],
  };

  const filesData = [];
  let filesScanned = 0;
  let skippedByMaxFiles = 0;
  for (const filename of uniqueSourceFiles(inputs, EXTENSIONS, sourceFiles)) {
    if (filesScanned >= maxFiles) {
      skippedByMaxFiles += 1;
      continue;
    }
    const relFile = path.relative(base, filename).split(path.sep).join('/');
    const ext = path.extname(filename).toLowerCase();
    const source = fs.readFileSync(filename, 'utf8');
    filesData.push({ relFile, ext, source, ...prepareFile(source, ext) });
    filesScanned += 1;
  }

  // Pass 1: collect :root / @theme token definitions & Tailwind v4 color overrides
  collectCssThemeOverrides(filesData, repo);

  // Pass 2: run visual hygiene checks using resolved theme tokens
  for (const file of filesData) {
    for (const finding of scanFile(file, repo)) findings.push(finding);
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
    target: targets.length === 1 ? targets[0] : base,
    ...(targets.length > 1 ? { targets } : {}),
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
      const report = scanVisual(opts.targets, { maxFiles: opts.maxFiles });
      if (opts.strict && report.filesScanned === 0) {
        report.summary.warning = 'No supported frontend files were scanned. Check the target paths and file types.';
      }
      process.stdout.write(opts.json ? `${JSON.stringify(report, null, 2)}\n` : formatMarkdown(report));
      if (opts.strict && (report.filesScanned === 0 || report.summary.bySeverity.high > 0 || report.truncated)) {
        process.exitCode = 1;
      }
    }
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 2;
  }
}
