import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STYLE_EXTENSIONS = new Set(['.css', '.scss', '.sass', '.less']);
const MARKUP_EXTENSIONS = new Set(['.html', '.htm', '.svg', '.vue', '.svelte']);
const SCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const NATIVE_EXTENSIONS = new Set(['.swift', '.xml', '.kt', '.dart']);
const CODE_EXTENSIONS = new Set([...STYLE_EXTENSIONS, ...MARKUP_EXTENSIONS, ...SCRIPT_EXTENSIONS, ...NATIVE_EXTENSIONS, '.json']);
const FONT_BINARY_EXTENSIONS = new Set(['.ttf', '.otf', '.woff', '.woff2', '.ttc']);
const BUILD_ARTIFACT_DIRS = new Set([
  'dist', 'build', '.next', 'out', '.nuxt', '.svelte-kit', '.output',
]);
const SKIPPED_DIRS = new Set([
  'node_modules', '.git', 'coverage', 'vendor', '.cache', 'Pods', ...BUILD_ARTIFACT_DIRS,
]);
const SKIPPED_FILES = new Set([
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'font-whitelist.json',
]);

const WHITELIST_PATH = fileURLToPath(new URL('../references/font-whitelist.json', import.meta.url));
const WHITELIST = JSON.parse(fs.readFileSync(WHITELIST_PATH, 'utf8'));

function normalizeName(raw) {
  return raw
    .replace(/!important\b/gi, '')
    .replace(/^[\s"'`]+|[\s"'`]+$/g, '')
    .replace(/[_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeLoose(raw) {
  return normalizeName(raw).replace(/[-_\s]+/g, '');
}

function buildLookup(entries) {
  const exact = new Map();
  const loose = new Map();
  for (const entry of entries) {
    const names = [entry.name, ...(entry.aliases ?? [])];
    for (const candidate of names) {
      exact.set(normalizeName(candidate), entry);
      loose.set(normalizeLoose(candidate), entry);
    }
  }
  return { exact, loose };
}

const GENERIC_KEYWORDS = new Set(WHITELIST.genericAndSystemKeywords.map(normalizeName));
const SAFE_LOOKUP = buildLookup(WHITELIST.safeCommercial);
const VERIFY_LOOKUP = buildLookup(WHITELIST.verifyRequired);
const FALLBACK_LOOKUP = buildLookup(WHITELIST.systemFallbackFonts);
const RESTRICTED_LOOKUP = buildLookup(WHITELIST.restrictedOrPaid);
const RESTRICTED_PATTERNS = WHITELIST.restrictedPatterns.map((item) => ({
  ...item,
  regex: new RegExp(item.pattern, 'i'),
}));
const APPROVED_CDN_HOSTS = new Set(WHITELIST.cdnRules.approvedHosts);
const SUBSCRIPTION_CDN_HOSTS = new Set(WHITELIST.cdnRules.subscriptionHosts);

function lookup(map, norm, loose) {
  return map.exact.get(norm) ?? map.loose.get(loose) ?? null;
}

function isIgnorableFontToken(raw) {
  const cleaned = raw.replace(/!important\b/gi, '').trim();
  if (!cleaned) return true;
  if (/^(?:env|theme|calc)\s*\(/i.test(cleaned)) return true;
  if (/\$[\{\w]|@[\w-]+|\{\{|\}\}|`/.test(cleaned)) return true;
  if (/^(?:\d+(?:\.\d+)?(?:px|rem|em|pt|%)?|true|false|null|undefined)$/i.test(cleaned)) return true;
  if (!/[\p{L}]/u.test(cleaned)) return true;
  return false;
}

function expandVarFallbacks(tokens) {
  const expanded = [];
  for (const token of tokens) {
    const varMatch = /^var\(\s*--[\w-]+\s*,\s*([\s\S]+)\)$/i.exec(token.replace(/!important\b/gi, '').trim());
    if (varMatch) {
      expanded.push(...expandVarFallbacks(splitFontList(varMatch[1])));
      continue;
    }
    if (/^var\s*\(/i.test(token.trim())) continue;
    expanded.push(token);
  }
  return expanded;
}

export function classifyFont(rawName, { isEmbedded = false, isPrimary = true, isQuoted = false } = {}) {
  const displayName = rawName.replace(/^[\s"'`]+|[\s"'`]+$/g, '').trim();
  const norm = normalizeName(displayName);
  const loose = normalizeLoose(displayName);
  if (!norm) return { tier: 'generic', canonical: '' };

  // Per CSS Fonts spec, quoted names (e.g. "FangSong", "system-ui") and @font-face families
  // are explicit family names, not CSS generic keywords.
  if (!isQuoted && !isEmbedded && GENERIC_KEYWORDS.has(norm)) {
    return { tier: 'generic', canonical: norm };
  }

  const safe = lookup(SAFE_LOOKUP, norm, loose);
  if (safe) {
    // Keep exact matched entry name (split families so e.g. Fira Sans != Fira Code, Noto Sans JP != SC)
    return { tier: 'safe', canonical: safe.name, license: safe.license, entry: safe };
  }

  const verify = lookup(VERIFY_LOOKUP, norm, loose);
  if (verify) {
    return {
      tier: 'verify',
      canonical: displayName,
      rule: 'font-version-verify',
      severity: 'medium',
      detail: `${displayName} (${verify.license}): ${verify.note}`,
    };
  }

  const systemFallback = lookup(FALLBACK_LOOKUP, norm, loose);
  if (systemFallback) {
    if (isEmbedded) {
      return {
        tier: 'restricted',
        canonical: displayName,
        rule: 'font-restricted-or-paid',
        severity: 'high',
        detail: `${displayName} (embedded via @font-face or bundled asset): ${systemFallback.reason}`,
      };
    }
    if (isPrimary) {
      // Referencing an OS-installed font in a web CSS stack does not distribute font files,
      // so flag as medium advisory rather than blocking high — warn against bundling/non-OS export.
      return {
        tier: 'system-web-primary',
        canonical: displayName,
        rule: 'system-font-web-notice',
        severity: 'medium',
        detail: `${displayName} referenced as primary OS font without a leading open font. Browser-only CSS references do not redistribute font binaries, but cause cross-OS drift and must never be bundled or copied into non-OS commercial exports without confirming license terms.`,
      };
    }
    return {
      tier: 'system-fallback',
      canonical: displayName,
      rule: 'system-fallback-notice',
      severity: 'low',
      detail: `${displayName} used as trailing OS fallback. Never embed or redistribute its font files; prefer open-licensed stacks to avoid cross-OS drift.`,
    };
  }

  const restricted = lookup(RESTRICTED_LOOKUP, norm, loose);
  if (restricted) {
    return {
      tier: 'restricted',
      canonical: displayName,
      rule: 'font-restricted-or-paid',
      severity: 'high',
      detail: `${displayName}: ${restricted.reason}`,
    };
  }

  for (const item of RESTRICTED_PATTERNS) {
    if (item.regex.test(norm)) {
      return {
        tier: 'restricted',
        canonical: displayName,
        rule: 'font-restricted-or-paid',
        severity: 'high',
        detail: `${displayName} matches ${item.label}: ${item.reason}`,
      };
    }
  }

  return {
    tier: 'unknown',
    canonical: displayName,
    rule: 'font-unknown',
    severity: 'medium',
    detail: `Unknown font "${displayName}" is not in the open-license whitelist. Verify its upstream commercial license before shipping.`,
  };
}

function* walkDir(dir, { includeBuild = false, skippedBuildDirs = null, root = dir } = {}) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (BUILD_ARTIFACT_DIRS.has(entry.name)) {
        if (includeBuild) {
          yield* walkDir(fullPath, { includeBuild, skippedBuildDirs, root });
        } else if (skippedBuildDirs) {
          skippedBuildDirs.add(path.relative(root, fullPath).split(path.sep).join('/'));
        }
        continue;
      }
      if (!SKIPPED_DIRS.has(entry.name) && entry.name !== '.turbo') {
        yield* walkDir(fullPath, { includeBuild, skippedBuildDirs, root });
      }
      continue;
    }
    if (!entry.isFile() || SKIPPED_FILES.has(entry.name)) continue;
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(entry.name)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (CODE_EXTENSIONS.has(ext)) yield { kind: 'code', path: fullPath, ext };
    else if (FONT_BINARY_EXTENSIONS.has(ext)) yield { kind: 'font', path: fullPath, ext };
  }
}

function stripComments(source, ext) {
  if (ext === '.json') return source;
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|<!--[\s\S]*?(?:-->|$)|\b(?:url\([^)]*\)|(?:https?|ftp|file):\/\/[^\s<>"'`]+)|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`/gi;
  return source.replace(tokens, (token) => (
    /^[/<]/.test(token) ? token.replace(/[^\r\n]/g, ' ') : token
  ));
}

function unescapeString(str) {
  return str.replace(/\\(["'\\])/g, '$1');
}

function splitFontList(raw) {
  const parts = [];
  let current = '';
  let quote = null;
  let depth = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      if (ch === '\\' && i + 1 < raw.length) {
        current += ch + raw[i + 1];
        i += 1;
      } else {
        if (ch === quote) quote = null;
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === '(') {
      depth += 1;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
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

function isInsideRanges(index, ranges) {
  return ranges.some(([start, end]) => index >= start && index <= end);
}

function extractGoogleFontFamilies(urlStr) {
  const families = [];
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    return families;
  }
  for (const value of parsed.searchParams.getAll('family')) {
    for (const part of value.split('|')) {
      const name = part.split(':')[0].replace(/\+/g, ' ').trim();
      if (name) families.push(name);
    }
  }
  return families;
}

function stripWeightOnly(stem) {
  return stem
    .replace(/[-_ ]+(?:thin|extralight|ultralight|light|regular|normal|book|roman|medium|semibold|demibold|bold|extrabold|ultrabold|black|heavy|italic|oblique|variable|vf|subset|latin|\d{3})+(?=$|[-_ ])/gi, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

function stripWeightAndRegion(stem) {
  return stripWeightOnly(stem)
    .replace(/(?:^|\s)(?:cjk|sc|tc|cn|jp|kr)(?=$|\s)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FONT_LICENSE_TEXT_RE = /\b(?:open font license|sil ofl|font software|reserved font name|apache license|mit license|ubuntu font licence)\b/i;

function hasSameDirFontLicense(fontPath) {
  const dir = path.dirname(fontPath);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isFile()) continue;
    // Require non-empty recognizable open font license text for OFL.txt / FONT_LICENSE* / LICENSE*
    // so an empty placeholder file cannot bypass verification.
    if (/^(?:ofl(?:\.txt|\.md)?|font[-_]?license(?:\.txt|\.md)?|license(?:\.txt|\.md)?|copying(?:\.txt)?)$/i.test(e.name)) {
      try {
        const head = fs.readFileSync(path.join(dir, e.name), 'utf8').slice(0, 4000).trim();
        if (head.length >= 20 && FONT_LICENSE_TEXT_RE.test(head)) {
          return true;
        }
      } catch {
        // ignore unreadable sibling file
      }
    }
  }
  return false;
}

function classifyFontBinaryName(stem) {
  const withRegion = stripWeightOnly(stem) || stem;
  const firstPass = classifyFont(withRegion, { isEmbedded: true, isPrimary: true, isQuoted: true });
  if (firstPass.tier !== 'unknown') return { guessedFamily: withRegion, result: firstPass };

  const withoutRegion = stripWeightAndRegion(stem);
  if (withoutRegion && withoutRegion !== withRegion) {
    const secondPass = classifyFont(withoutRegion, { isEmbedded: true, isPrimary: true, isQuoted: true });
    if (secondPass.tier !== 'unknown') return { guessedFamily: withoutRegion, result: secondPass };
  }
  return { guessedFamily: withRegion, result: firstPass };
}

function scanCssChunk(chunk, baseOffset, isSass, evaluateStack, evaluateEmbeddedBinaryRef) {
  const fontFaceRanges = [];
  for (const match of chunk.matchAll(/@font-face\s*\{([\s\S]*?)\}/gi)) {
    const blockStart = baseOffset + match.index;
    const blockEnd = blockStart + match[0].length;
    fontFaceRanges.push([blockStart, blockEnd]);
    const braceOffset = match[0].indexOf('{') + 1;
    const body = match[1];
    const ff = /(?<![\w-])font-family\s*:\s*([^;{}<>]+)/i.exec(body);
    if (ff) {
      evaluateStack(ff[1], blockStart + braceOffset + ff.index, { isEmbedded: true });
    }
    // Also inspect @font-face src: url(...) filenames so an alias like `font-family: Inter`
    // cannot mask an embedded proprietary binary like `url("/fonts/Gotham-Bold.woff2")`.
    for (const srcUrl of body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      const target = srcUrl[1].trim();
      if (/^(?:data:|https?:|\/\/)/i.test(target)) continue;
      const cleanPath = target.split(/[?#]/)[0];
      const ext = path.extname(cleanPath).toLowerCase();
      if (FONT_BINARY_EXTENSIONS.has(ext)) {
        const stem = path.basename(cleanPath, ext);
        evaluateEmbeddedBinaryRef(stem, blockStart + braceOffset + srcUrl.index, path.basename(cleanPath));
      }
    }
  }

  const valuePattern = isSass ? '[^;{}<>\\r\\n]+' : '[^;{}<>]+';
  const cssFontFamily = new RegExp(
    String.raw`(?<![\w-])(font-family|--font-(?!(?:size|weight|style|variant|stretch|feature|kerning|optical|display)\b)[\w-]+)\s*:\s*(${valuePattern})`,
    'gi',
  );
  for (const match of chunk.matchAll(cssFontFamily)) {
    const absIndex = baseOffset + match.index;
    if (isInsideRanges(absIndex, fontFaceRanges)) continue;
    const val = match[2].trim();
    if (/^(?:string|number|boolean|any|unknown)\b/i.test(val)) continue;
    evaluateStack(val, absIndex, { isEmbedded: false });
  }

  // Match CSS `font:` shorthand (numeric sizes AND keyword sizes like small/medium/large)
  const sizeToken = String.raw`(?:\d+(?:\.\d+)?(?:px|rem|em|pt|%|vh|vw|ch|ex)|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)(?:\s*\/\s*[\d.a-z%]+)?`;
  const cssFontShorthand = new RegExp(
    String.raw`(?<![\w-])font\s*:\s*[^;{}<>"]*?${sizeToken}\s+(${valuePattern})`,
    'gi',
  );
  for (const match of chunk.matchAll(cssFontShorthand)) {
    const absIndex = baseOffset + match.index;
    if (isInsideRanges(absIndex, fontFaceRanges)) continue;
    evaluateStack(match[1], absIndex, { isEmbedded: false });
  }
}

function scanCodeFile(source, relFile, ext, whitelistMatchedFonts, flaggedFonts) {
  const code = stripComments(source, ext);
  const locate = indexToLineMapper(source);
  const findings = [];
  const seen = new Set();

  const record = (index, rule, severity, fontName, detail) => {
    const { line, snippet } = locate(index);
    const dedupKey = severity === 'low'
      ? `file:${rule}:${normalizeName(fontName)}`
      : `${line}:${rule}:${normalizeName(fontName)}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    if (severity === 'high' || severity === 'medium') flaggedFonts.add(fontName);
    findings.push({ rule, severity, file: relFile, line, font: fontName, snippet, detail });
  };

  const evaluateStack = (rawList, index, { isEmbedded = false } = {}) => {
    const tokens = expandVarFallbacks(splitFontList(rawList));
    let hasSafeOrGenericBefore = false;
    for (const token of tokens) {
      if (isIgnorableFontToken(token)) continue;
      const trimmed = token.replace(/!important\b/gi, '').trim();
      const isQuoted = /^["'`].*["'`]$/.test(trimmed);
      const cleanToken = trimmed.replace(/^["'`]+|["'`]+$/g, '').trim();
      const result = classifyFont(cleanToken, {
        isEmbedded,
        isPrimary: isEmbedded || !hasSafeOrGenericBefore,
        isQuoted,
      });
      if (result.tier === 'safe') {
        whitelistMatchedFonts.add(result.canonical);
        hasSafeOrGenericBefore = true;
      } else if (result.tier === 'generic') {
        hasSafeOrGenericBefore = true;
      } else if (result.rule) {
        record(index, result.rule, result.severity, result.canonical, result.detail);
      }
    }
  };

  const evaluateEmbeddedBinaryRef = (stem, index, basename) => {
    const { result } = classifyFontBinaryName(stem);
    if (result.tier === 'restricted' || result.tier === 'verify') {
      record(
        index,
        result.rule,
        result.severity,
        result.canonical,
        `@font-face src "${basename}" references ${result.canonical}: ${result.detail}`,
      );
    }
  };

  if (STYLE_EXTENSIONS.has(ext)) {
    scanCssChunk(code, 0, ext === '.sass', evaluateStack, evaluateEmbeddedBinaryRef);
  }

  if (MARKUP_EXTENSIONS.has(ext)) {
    for (const styleTag of code.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      const innerOffset = styleTag.index + styleTag[0].indexOf('>') + 1;
      scanCssChunk(styleTag[1], innerOffset, false, evaluateStack, evaluateEmbeddedBinaryRef);
    }
    for (const styleAttr of code.matchAll(/(?<![\w-])style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const value = styleAttr[1] ?? styleAttr[2] ?? '';
      const quoteChar = styleAttr[1] !== undefined ? '"' : "'";
      const innerOffset = styleAttr.index + styleAttr[0].indexOf(quoteChar) + 1;
      scanCssChunk(value, innerOffset, false, evaluateStack, evaluateEmbeddedBinaryRef);
    }
    for (const attr of code.matchAll(/(?<![\w-])font-family\s*=\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)')/gi)) {
      evaluateStack(attr[1] ?? attr[2] ?? '', attr.index, { isEmbedded: false });
    }
  }

  if (SCRIPT_EXTENSIONS.has(ext) || ext === '.vue' || ext === '.svelte') {
    const jsFontFamilyString = /(?<![\w-])['"]?fontFamily['"]?\s*:\s*(?:"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)')/g;
    for (const match of code.matchAll(jsFontFamilyString)) {
      evaluateStack(unescapeString(match[1] ?? match[2] ?? ''), match.index, { isEmbedded: false });
    }

    const twFontFamilyBlock = /(?<![\w-])['"]?fontFamily['"]?\s*:\s*\{([\s\S]*?)\}/g;
    for (const block of code.matchAll(twFontFamilyBlock)) {
      const braceOffset = block[0].indexOf('{') + 1;
      for (const arr of block[1].matchAll(/\[([\s\S]*?)\]/g)) {
        const items = [...arr[1].matchAll(/(?:"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)')/g)]
          .map((m) => unescapeString(m[1] ?? m[2] ?? ''))
          .filter(Boolean);
        if (items.length) {
          evaluateStack(items.join(', '), block.index + braceOffset + arr.index, { isEmbedded: false });
        }
      }
    }

    for (const tpl of code.matchAll(/`([\s\S]*?)`/g)) {
      if (/\bfont(?:-family)?\s*:|@font-face\b/i.test(tpl[1])) {
        scanCssChunk(tpl[1], tpl.index + 1, false, evaluateStack, evaluateEmbeddedBinaryRef);
      }
    }

    const nextFontGoogle = /import\s*\{([^}]+)\}\s*from\s*['"]next\/font\/google['"]/g;
    for (const match of code.matchAll(nextFontGoogle)) {
      for (const item of match[1].split(',')) {
        const imported = item.split(/\s+as\s+/i)[0].trim();
        if (!imported) continue;
        evaluateStack(imported.replace(/_/g, ' '), match.index, { isEmbedded: true });
      }
    }

    const fontsourceImport = /from\s*['"]@fontsource(?:-variable)?\/([a-z0-9-]+)(?:\/[^'"]*)?['"]|import\s*['"]@fontsource(?:-variable)?\/([a-z0-9-]+)(?:\/[^'"]*)?['"]/gi;
    for (const match of code.matchAll(fontsourceImport)) {
      const pkg = (match[1] ?? match[2] ?? '').replace(/-/g, ' ');
      if (pkg) evaluateStack(pkg, match.index, { isEmbedded: true });
    }
  }

  // Native mobile / desktop font declarations (SwiftUI/UIKit/AppKit, Android XML, Flutter Dart)
  if (ext === '.swift') {
    const swiftCustom = /(?:\.custom|\b(?:UI|NS)Font)\s*\(\s*(?:name\s*:\s*)?"([^"\r\n]+)"/g;
    for (const match of code.matchAll(swiftCustom)) {
      evaluateStack(match[1], match.index, { isEmbedded: true });
    }
  } else if (ext === '.xml') {
    const androidAttr = /\b(?:android:)?fontFamily\s*=\s*"([^"\r\n]+)"/gi;
    for (const match of code.matchAll(androidAttr)) {
      const val = match[1].trim();
      if (!val.startsWith('@')) evaluateStack(val, match.index, { isEmbedded: false });
    }
    const androidItem = /<item\s+name="(?:android:)?fontFamily"\s*>([^<\r\n]+)<\/item>/gi;
    for (const match of code.matchAll(androidItem)) {
      const val = match[1].trim();
      if (!val.startsWith('@')) evaluateStack(val, match.index, { isEmbedded: false });
    }
  } else if (ext === '.dart' || ext === '.kt') {
    for (const match of code.matchAll(/\bfontFamily\s*[:=]\s*["']([^"'\r\n]+)["']/g)) {
      evaluateStack(match[1], match.index, { isEmbedded: true });
    }
  }

  if (ext !== '.json') {
    const urls = /(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'<>`)]+/gi;
    for (const match of code.matchAll(urls)) {
      const rawUrl = match[0].replace(/&amp;/gi, '&').replace(/[;,]+$/, '');
      const normalizedUrl = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
      let parsed;
      try {
        parsed = new URL(normalizedUrl);
      } catch {
        continue;
      }
      const host = parsed.hostname.toLowerCase();
      if (host === 'fonts.googleapis.com') {
        for (const fam of extractGoogleFontFamilies(normalizedUrl)) {
          evaluateStack(fam, match.index, { isEmbedded: true });
        }
        continue;
      }
      if (SUBSCRIPTION_CDN_HOSTS.has(host)) {
        record(
          match.index,
          'font-external-cdn-risk',
          'medium',
          host,
          `Subscription font CDN (${host}). Confirm an active commercial license covering the target production domain/medium.`,
        );
        continue;
      }
      if (!APPROVED_CDN_HOSTS.has(host) && (/\.(?:woff2?|ttf|otf|ttc)(?:$|\?)/i.test(parsed.pathname) || /\/css2?\?.*family=/i.test(normalizedUrl))) {
        record(
          match.index,
          'font-external-cdn-risk',
          'medium',
          host,
          `External third-party font URL (${host}). Verify redistribution license and prefer self-hosted OFL fonts or official Google Fonts.`,
        );
      }
    }
  } else if (path.basename(relFile) === 'package.json') {
    for (const match of code.matchAll(/"@fontsource(?:-variable)?\/([a-z0-9-]+)"/gi)) {
      const pkg = match[1].replace(/-/g, ' ');
      if (pkg) evaluateStack(pkg, match.index, { isEmbedded: true });
    }
  } else {
    for (const match of code.matchAll(/"(?:fontFamily|font-family|font(?:Sans|Serif|Mono))"\s*:\s*"((?:\\.|[^"\\\r\n])*)"/gi)) {
      evaluateStack(unescapeString(match[1]), match.index, { isEmbedded: false });
    }
  }

  return findings;
}

export function scanFonts(targetDir = '.', { maxFiles = 3000, includeBuild = false } = {}) {
  const target = path.resolve(targetDir);
  if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Not a directory: ${target}`);
  }

  const findings = [];
  const whitelistMatchedFonts = new Set();
  const flaggedFonts = new Set();
  const skippedBuildDirs = new Set();
  let filesScanned = 0;
  let skippedByMaxFiles = 0;
  let fontFilesScanned = 0;

  for (const item of walkDir(target, { includeBuild, skippedBuildDirs, root: target })) {
    const relFile = path.relative(target, item.path).split(path.sep).join('/');
    if (item.kind === 'code') {
      if (filesScanned >= maxFiles) {
        skippedByMaxFiles += 1;
        continue;
      }
      const source = fs.readFileSync(item.path, 'utf8');
      for (const finding of scanCodeFile(source, relFile, item.ext, whitelistMatchedFonts, flaggedFonts)) {
        findings.push(finding);
      }
      filesScanned += 1;
    } else if (item.kind === 'font') {
      fontFilesScanned += 1;
      const stem = path.basename(item.path, item.ext);
      const { guessedFamily, result } = classifyFontBinaryName(stem);
      const licensed = hasSameDirFontLicense(item.path);

      if (result.tier === 'safe') {
        if (licensed) {
          whitelistMatchedFonts.add(result.canonical);
        } else {
          // Require a non-empty companion OFL.txt/font license alongside bundled binaries rather than trusting filename alone
          flaggedFonts.add(result.canonical);
          findings.push({
            rule: 'font-version-verify',
            severity: 'medium',
            file: relFile,
            line: 0,
            font: result.canonical,
            snippet: path.basename(item.path),
            detail: `Bundled font binary "${path.basename(item.path)}" matches whitelisted name ${result.canonical} (${result.license}), but lacks a valid non-empty same-directory OFL.txt / font LICENSE file to verify authenticity and satisfy redistribution notice terms.`,
          });
        }
      } else if (result.tier === 'restricted') {
        flaggedFonts.add(result.canonical);
        findings.push({
          rule: 'font-restricted-or-paid',
          severity: 'high',
          file: relFile,
          line: 0,
          font: result.canonical,
          snippet: path.basename(item.path),
          detail: `Bundled font binary "${path.basename(item.path)}" matches restricted typeface ${result.canonical}. ${result.detail}`,
        });
      } else if (result.tier === 'verify') {
        flaggedFonts.add(result.canonical);
        findings.push({
          rule: 'font-version-verify',
          severity: 'medium',
          file: relFile,
          line: 0,
          font: result.canonical,
          snippet: path.basename(item.path),
          detail: `Bundled font binary "${path.basename(item.path)}": ${result.detail}`,
        });
      } else if (!licensed) {
        flaggedFonts.add(guessedFamily);
        findings.push({
          rule: 'font-unverified-local-binary',
          severity: 'high',
          file: relFile,
          line: 0,
          font: guessedFamily,
          snippet: path.basename(item.path),
          detail: `Bundled font binary "${path.basename(item.path)}" is not in the open-license whitelist and has no same-directory OFL.txt / font LICENSE file.`,
        });
      } else {
        flaggedFonts.add(guessedFamily);
        findings.push({
          rule: 'font-unknown',
          severity: 'medium',
          file: relFile,
          line: 0,
          font: guessedFamily,
          snippet: path.basename(item.path),
          detail: `Bundled font binary "${path.basename(item.path)}" has a same-directory font LICENSE file but is not in the built-in whitelist. Confirm commercial terms manually.`,
        });
      }
    }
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
    skippedBuildDirs: [...skippedBuildDirs].sort(),
    truncated: skippedByMaxFiles > 0,
    fontFilesScanned,
    summary: {
      totalFindings: findings.length,
      bySeverity,
      byRule,
      whitelistMatchedFonts: [...whitelistMatchedFonts].sort(),
      flaggedFonts: [...flaggedFonts].sort(),
      truncated: skippedByMaxFiles > 0,
    },
    findings,
  };
}

function formatMarkdown(report) {
  const { target, filesScanned, skippedByMaxFiles, skippedBuildDirs, truncated, fontFilesScanned, summary, findings } = report;
  const lines = [
    '# Font License Preflight Scan',
    '',
    `Target: ${target}`,
    `Code files scanned: ${filesScanned}${truncated ? ` (TRUNCATED: ${skippedByMaxFiles} files skipped due to --max-files limit)` : ''} | Font binaries scanned: ${fontFilesScanned}`,
    `Whitelist-matched fonts (static match only — verify upstream LICENSE/font metadata before release): ${summary.whitelistMatchedFonts.length ? summary.whitelistMatchedFonts.join(', ') : 'none detected'}`,
    '',
    '| Rule | Findings |',
    '| :--- | ---: |',
    `| Total (high: ${summary.bySeverity.high}, medium: ${summary.bySeverity.medium}, low: ${summary.bySeverity.low}) | ${summary.totalFindings} |`,
  ];
  if (skippedBuildDirs.length > 0) {
    lines.push('', `> Build artifact note: Skipped nested build director${skippedBuildDirs.length === 1 ? 'y' : 'ies'}: ${skippedBuildDirs.map((d) => `\`${d}\``).join(', ')}. Before shipping, run \`scan-fonts.mjs <build-dir>\` directly on your release output (or pass \`--include-build\`).`);
  }
  if (filesScanned === 0 && fontFilesScanned === 0) {
    lines.push('', '> Coverage note: No supported code or font binary files were found under this target. Verify custom/native font declarations manually if applicable.');
  }
  for (const [rule, count] of Object.entries(summary.byRule)) {
    lines.push(`| ${rule} | ${count} |`);
  }
  for (const [rule, count] of Object.entries(summary.byRule)) {
    lines.push('', `## ${rule}`);
    const list = findings.filter((item) => item.rule === rule);
    for (const item of list.slice(0, 25)) {
      const loc = item.line ? `${item.file}:${item.line}` : item.file;
      lines.push(`- [${item.severity}] \`${loc}\` (${item.font}) — ${item.detail}`);
    }
    if (count > 25) lines.push(`- ...and ${count - 25} more.`);
  }
  lines.push('', '> Note: Built-in whitelist is an engineering preflight guard, not legal advice. Confirm upstream LICENSE files before commercial release.');
  return `${lines.join('\n')}\n`;
}

function parseCli(argv) {
  const opts = { target: '.', json: false, strict: false, includeBuild: false, maxFiles: 3000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--strict') opts.strict = true;
    else if (arg === '--include-build') opts.includeBuild = true;
    else if (arg === '--max-files') {
      const parsed = Number(argv[i + 1]);
      if (!Number.isInteger(parsed) || parsed < 1) throw new Error('--max-files requires a positive integer');
      opts.maxFiles = parsed;
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      process.stdout.write('Usage: node scan-fonts.mjs [target-dir] [--json] [--strict] [--include-build] [--max-files N]\n');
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
      const report = scanFonts(opts.target, { maxFiles: opts.maxFiles, includeBuild: opts.includeBuild });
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
