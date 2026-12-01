import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STYLE_EXTENSIONS = new Set(['.css', '.scss', '.sass', '.less']);
const MARKUP_EXTENSIONS = new Set(['.html', '.htm', '.svg', '.xml', '.vue', '.svelte']);
const SCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const NATIVE_EXTENSIONS = new Set(['.swift', '.kt', '.kts', '.dart', '.java', '.m', '.mm']);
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

const JS_STRING = /"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|`/.source;
const MARKUP_REGION = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b((?:"[^"]*"|'[^']*'|[^'"<>])*)>([\s\S]*?)<\/\1\s*>|<[a-z][\w:.-]*(?=\s|\/?>)(?:"[^"]*"|'[^']*'|[^'"<>])*>/gi;

function blank(token) {
  return token.replace(/[^\r\n]/g, ' ');
}

function endOfScriptExpression(source, start) {
  const tokens = new RegExp(JS_STRING + /|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|[{}]/.source, 'g');
  tokens.lastIndex = start + 1;
  let depth = 1;
  for (let token; (token = tokens.exec(source));) {
    if (token[0] === '`') tokens.lastIndex = readTemplate(source, token.index).end;
    else if (token[0] === '{') depth += 1;
    else if (token[0] === '}' && --depth === 0) return tokens.lastIndex;
  }
  return source.length;
}

function readTemplate(source, start, extractCss = false) {
  let offset = start + 1;
  const parts = [];
  for (let i = offset; i < source.length; i += 1) {
    if (source[i] === '`') {
      if (extractCss) parts.push(source.slice(offset, i));
      return { end: i + 1, css: extractCss ? parts.join('') : '' };
    }
    if (source[i] === '\\') {
      i += 1;
    } else if (source.startsWith('${', i)) {
      const end = endOfScriptExpression(source, i + 1);
      if (extractCss) parts.push(source.slice(offset, i), blank(source.slice(i, end)));
      offset = end;
      i = end - 1;
    }
  }
  return { end: source.length, css: '' };
}

function* scriptLiterals(source) {
  const tokens = new RegExp(JS_STRING, 'g');
  for (let token; (token = tokens.exec(source));) {
    const template = token[0] === '`' ? readTemplate(source, token.index, true) : null;
    if (template) tokens.lastIndex = template.end;
    yield { start: token.index, end: tokens.lastIndex, css: template?.css };
  }
}

function stripCodeComments(source, lineComments) {
  const protectedTokens = /\b(?:url\([^)]*\)|(?:https?|ftp|file):\/\/[^\s<>"'`]+)/.source;
  const comments = lineComments ? /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*/ : /\/\*[\s\S]*?(?:\*\/|$)/;
  const tokens = new RegExp([protectedTokens, JS_STRING, comments.source].join('|'), 'gi');
  let offset = 0;
  const parts = [];
  for (let token; (token = tokens.exec(source));) {
    if (token[0] === '`') {
      tokens.lastIndex = readTemplate(source, token.index).end;
    } else if (token[0].startsWith('/')) {
      parts.push(source.slice(offset, token.index), blank(token[0]));
      offset = tokens.lastIndex;
    }
  }
  return offset ? parts.join('') + source.slice(offset) : source;
}

function stripMarkupComments(source) {
  return source.replace(MARKUP_REGION, (region, tag, attrs, body) => {
    if (region.startsWith('<!--')) return blank(region);
    if (!tag) return region;
    const start = tag.length + attrs.length + 2;
    const lineComments = tag.toLowerCase() === 'script' || /\blang\s*=\s*["']?(?:scss|sass|less)\b/i.test(attrs);
    return region.slice(0, start) + stripCodeComments(body, lineComments) + region.slice(start + body.length);
  });
}

function* markupAttributes(tag, isSvelte) {
  const head = /^<[a-z][\w:.-]*/i.exec(tag);
  const attrName = /[^\s=/<>]+/y;
  const attrValue = /"([^"]*)"|'([^']*)'|[^\s>"']+/y;
  let i = head[0].length;
  while (i < tag.length && tag[i] !== '>') {
    if (/\s/.test(tag[i])) { i += 1; continue; }
    if (isSvelte && tag[i] === '{') {
      i = endOfScriptExpression(tag, i);
      continue;
    }
    attrName.lastIndex = i;
    const name = attrName.exec(tag);
    if (!name) return;
    i = attrName.lastIndex;
    while (/\s/.test(tag[i] ?? '')) i += 1;
    if (tag[i] !== '=') continue;
    i += 1;
    while (/\s/.test(tag[i] ?? '')) i += 1;
    if (isSvelte && tag[i] === '{') {
      const end = endOfScriptExpression(tag, i);
      yield { name: name[0].toLowerCase(), value: tag.slice(i + 1, end - 1), offset: i + 1, expression: true };
      i = end;
      continue;
    }
    attrValue.lastIndex = i;
    const value = attrValue.exec(tag);
    if (!value) return;
    const quoted = value[1] !== undefined || value[2] !== undefined;
    yield { name: name[0].toLowerCase(), value: value[1] ?? value[2] ?? value[0], offset: i + Number(quoted), expression: false };
    i = attrValue.lastIndex;
  }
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
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [start, end] = ranges[middle];
    if (index < start) high = middle - 1;
    else if (index > end) low = middle + 1;
    else return true;
  }
  return false;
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

const FONT_LICENSE_FILE_RE = /^(?:ofl|font[-_]?license|license|copying)(?:\.txt|\.md)?$/i;
const FONT_LICENSE_RESTRICTIONS = [
  /\bnon\s*commercial\b/i,
  /\b(?:for|only)\s+personal\s+use\b|\bpersonal\s+use\s+(?:only|exclusively)\b/i,
  /\b(?:trial|demo|evaluation)\s+(?:(?:use|purposes?)\s+)?only\b/i,
  /\b(?:no|not(?:\s+(?:licensed|permitted|allowed))?\s+for)\s+(?:any\s+)?commercial\b/i,
  /\bcommercial\s+(?:use|purposes?)\s+(?:(?:is|are)\s+)?(?:prohibited|forbidden|restricted|not\s+(?:allowed|permitted)|requires?\s+(?:a\s+)?(?:separate\s+)?licen[cs]e)\b/i,
  /\b(?:requires?\s+(?:a\s+)?separate\s+(?:commercial\s+)?|separate\s+commercial\s+)licen[cs]es?\b/i,
  /\b(?:fonts?(?:\s+(?:files?|software|binaries))?\s+(?:(?:is|are)\s+)?excluded|exclud(?:e|es|ing)\s+(?:(?:the|all|any|bundled|included)\s+)*fonts?)\b/i,
  /\b(?:application|app)\s+(?:source(?:\s+code)?|code)\s+only\b/i,
];
const PERMISSION_GRANT_RE = /\bpermission is hereby granted,\s*free of charge\b/i;

function isOpenFontLicense(text, filename) {
  const license = text.replace(/\s+/g, ' ').trim();
  // The IPA grant explicitly allows both commercial and non-commercial use.
  const restrictions = license.replace(/[\u2010-\u2015\u2212-]/g, ' ')
    .replace(/\bcommercial\s+(?:or|and)\s+non\s*commercial\b/gi, '');
  if (FONT_LICENSE_RESTRICTIONS.some((pattern) => pattern.test(restrictions))) return false;

  if (/\bSIL Open Font License\b/i.test(license)) {
    return /\bpermission is hereby granted,\s*free of charge\b.*\b(?:use|modify|redistribute)\b/i.test(license);
  }
  if (/\bUbuntu Font Licen[cs]e\b/i.test(license)) {
    return PERMISSION_GRANT_RE.test(license) && /\bto propagate the Font Software\b/i.test(license);
  }
  if (/\bIPA Font License\b/i.test(license)) {
    return /\bgrants? to the Recipient a license to use the Licensed Program\b/i.test(license);
  }

  if (/\bApache License,?\s+Version\s+2\.0\b/i.test(license)) {
    const declaredFontScope = /\bfont(?:s|\s+(?:software|files?))?\s+(?:is|are)\s+licensed\s+under\s+(?:the\s+)?Apache License/i.test(license);
    return declaredFontScope || (/^font[-_]?license/i.test(filename) && /\bgrants? to You a perpetual\b/i.test(license));
  }

  const mitGrant = PERMISSION_GRANT_RE.exec(license);
  if (!mitGrant) return false;
  const grant = license.slice(mitGrant.index);
  const endOfGrant = /\bwithout restriction\b/i.exec(grant);
  if (!endOfGrant) return false;
  const fontsInGrant = /\b(?:a copy of|deal in)\s+(?:(?:the|this|these|any|bundled|included)\s+)*fonts?(?:\s+(?:software|files?|binaries))?(?=\s*(?:[.,;("']|and\b|to\b|$))/i;
  const fontsInNotice = /^\s*MIT License\s+(?:for\s+(?:(?:the|this|these|bundled|included)\s+)*fonts?(?:\s+(?:software|files?|binaries))?|\(\s*fonts?(?:\s+(?:software|files?|binaries))?\s*\))\s*[.:]?\s*$/im;
  const fontsLicensedUnderMit = /\bfonts?(?:\s+(?:software|files?|binaries))?\s+(?:is|are)\s+licensed\s+under\s+(?:the\s+)?MIT License\b/i;
  return fontsInGrant.test(grant.slice(0, endOfGrant.index))
    || fontsLicensedUnderMit.test(license.slice(0, mitGrant.index))
    || fontsInNotice.test(text.split(PERMISSION_GRANT_RE, 1)[0]);
}

function namesFontFamily(text, family) {
  const expected = normalizeLoose(family.normalize('NFKC'));
  const isFamily = (label) => {
    const name = label.trim().replace(/^[#*"“‘']+|[.*"”’']+$/g, '').trim();
    if (normalizeLoose(name) === expected) return true;
    const withoutLabel = name.replace(/^the\s+/i, '').replace(/\s+(?:fonts?|font famil(?:y|ies)|typeface|project authors)$/i, '');
    return normalizeLoose(withoutLabel) === expected;
  };
  // Match a family label or a notice that identifies the licensed font, rather than a word in the boilerplate.
  for (const line of text.normalize('NFKC').split(/\r?\n/)) {
    if (isFamily(line)) return true;
    if (/\b(?:not|except|exclud\w*)\b/i.test(line)) continue;
    const reserved = /\breserved font names?\s*[:=]?\s*(.+)$/i.exec(line)?.[1];
    const copyright = /\bcopyright\b.*?\d{4}(?:[-–]\d{4})?\s*[,;:]?\s*(.+)$/i.exec(line)?.[1]
      ?.replace(/\s*(?:\(|<)https?:\/\/.*$/i, '').replace(/,?\s+with Reserved Font Names?.*$/i, '');
    const subject = /^\s*(.+?)\s+(?:is|are)\s+(?:hereby\s+)?licensed\s+under\b/i.exec(line)?.[1];
    const coverage = /\blicen[cs]e\s+(?:for|covers|applies to)\s+(.+?)(?:[.;]|$)/i.exec(line)?.[1];
    const grant = /\bcopy of\s+(?:the\s+)?(.+?)\s+font\s+(?:software|files?)\b/i.exec(line)?.[1];
    for (const label of [reserved, copyright, subject, coverage, grant]) {
      if (label?.split(/,\s*|\s+and\s+/i).some(isFamily)) return true;
    }
  }
  return false;
}

function hasSameDirFontLicense(fontPath, requiredFamily) {
  const dir = path.dirname(fontPath);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isFile() || !FONT_LICENSE_FILE_RE.test(e.name)) continue;
    try {
      const text = fs.readFileSync(path.join(dir, e.name), 'utf8');
      if (isOpenFontLicense(text, e.name) && (!requiredFamily || namesFontFamily(text, requiredFamily))) return true;
    } catch {
      // Ignore unreadable sibling files.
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
  const syntax = chunk.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g, (value) => (
    value.replace(/[^\r\n]/g, '~')
  ));
  const readValue = (match, group, source = chunk) => source.slice(...match.indices[group]);
  const fontFaceRanges = [];
  for (const match of syntax.matchAll(/@font-face\s*\{([\s\S]*?)\}/gi)) {
    const blockStart = baseOffset + match.index;
    const blockEnd = blockStart + match[0].length;
    fontFaceRanges.push([blockStart, blockEnd]);
    const braceOffset = match[0].indexOf('{') + 1;
    const body = match[1];
    const bodySource = chunk.slice(match.index + braceOffset, blockEnd - baseOffset - 1);
    const ff = /(?<![\w-])font-family\s*:\s*([^;{}<>]+)/di.exec(body);
    if (ff) {
      evaluateStack(readValue(ff, 1, bodySource), blockStart + braceOffset + ff.index, { isEmbedded: true });
    }
    // Also inspect @font-face src: url(...) filenames so an alias like `font-family: Inter`
    // cannot mask an embedded proprietary binary like `url("/fonts/Gotham-Bold.woff2")`.
    for (const srcUrl of body.matchAll(/\burl\(\s*([^)]+)\)/dgi)) {
      const target = readValue(srcUrl, 1, bodySource).trim().replace(/^["']|["']$/g, '');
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
    String.raw`(?<![\w-])(?:font-family|--font-(?!(?:size|weight|style|variant|stretch|feature|kerning|optical)\b)[\w-]+)\s*:\s*(${valuePattern})`,
    'dgi',
  );
  for (const match of syntax.matchAll(cssFontFamily)) {
    const absIndex = baseOffset + match.index;
    if (isInsideRanges(absIndex, fontFaceRanges)) continue;
    const val = readValue(match, 1).trim();
    if (/^(?:string|number|boolean|any|unknown)\b/i.test(val)) continue;
    evaluateStack(val, absIndex, { isEmbedded: false });
  }

  // Match CSS `font:` shorthand (numeric sizes AND keyword sizes like small/medium/large)
  const sizeToken = String.raw`(?:\d+(?:\.\d+)?(?:px|rem|em|pt|%|vh|vw|ch|ex)|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)(?:\s*\/\s*[\d.a-z%]+)?`;
  const cssFontShorthand = new RegExp(
    String.raw`(?<![\w-])font\s*:\s*[^;{}<>"]*?${sizeToken}\s+(${valuePattern})`,
    'dgi',
  );
  for (const match of syntax.matchAll(cssFontShorthand)) {
    const absIndex = baseOffset + match.index;
    if (isInsideRanges(absIndex, fontFaceRanges)) continue;
    evaluateStack(readValue(match, 1), absIndex, { isEmbedded: false });
  }
}

function scanCodeFile(source, relFile, ext, whitelistMatchedFonts, flaggedFonts) {
  const code = ext === '.json' ? source : MARKUP_EXTENSIONS.has(ext)
    ? stripMarkupComments(source)
    : stripCodeComments(source, ext !== '.css');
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

  const scriptChunks = SCRIPT_EXTENSIONS.has(ext) ? [[code, 0]] : [];
  if (MARKUP_EXTENSIONS.has(ext)) {
    for (const region of code.matchAll(MARKUP_REGION)) {
      if (region[1]) {
        const innerOffset = region.index + region[1].length + region[2].length + 2;
        if (region[1].toLowerCase() === 'style') {
          scanCssChunk(region[3], innerOffset, /\blang\s*=\s*["']?sass\b/i.test(region[2]), evaluateStack, evaluateEmbeddedBinaryRef);
        } else {
          scriptChunks.push([region[3], innerOffset]);
        }
        continue;
      }
      for (const { name, value, offset: attrOffset, expression } of markupAttributes(region[0], ext === '.svelte')) {
        const offset = region.index + attrOffset;
        const vueStyle = ext === '.vue' && (name === ':style' || name === 'v-bind:style');
        const svelteStyle = ext === '.svelte' && name === 'style' && (expression || /^\s*\{/.test(value));
        if (vueStyle || svelteStyle) {
          scriptChunks.push([stripCodeComments(value, true), offset]);
        } else if (name === 'style') {
          scanCssChunk(stripCodeComments(value, false), offset, false, evaluateStack, evaluateEmbeddedBinaryRef);
        } else if (name === 'font-family') {
          evaluateStack(value, offset, { isEmbedded: false });
        }
      }
    }
  }

  for (const [script, offset] of scriptChunks) {
    const literals = [...scriptLiterals(script)];
    const literalRanges = literals.map(({ start, end }) => [start + 1, end - 1]);
    const jsFontFamilyString = /(?<![\w-])(?:fontFamily|"fontFamily"|'fontFamily')\s*:\s*(?:"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)')/g;
    for (const match of script.matchAll(jsFontFamilyString)) {
      if (!isInsideRanges(match.index, literalRanges)) {
        evaluateStack(unescapeString(match[1] ?? match[2] ?? ''), offset + match.index, { isEmbedded: false });
      }
    }

    const twFontFamilyBlock = /(?<![\w-])(?:fontFamily|"fontFamily"|'fontFamily')\s*:\s*\{([\s\S]*?)\}/g;
    for (const block of script.matchAll(twFontFamilyBlock)) {
      if (isInsideRanges(block.index, literalRanges)) continue;
      const braceOffset = block[0].indexOf('{') + 1;
      const stackValue = /(?:^|,)\s*(?:[\w$-]+|"[^"]*"|'[^']*')\s*:\s*(?:\[([^\]]*)\]|"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)')/g;
      for (const match of block[1].matchAll(stackValue)) {
        const items = match[1] === undefined ? [unescapeString(match[2] ?? match[3])]
          : [...match[1].matchAll(/(?:"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)')/g)]
            .map((m) => unescapeString(m[1] ?? m[2] ?? ''))
            .filter(Boolean);
        if (items.length) {
          const keyOffset = match[0].search(/[^\s,]/);
          evaluateStack(items.join(', '), offset + block.index + braceOffset + match.index + keyOffset, { isEmbedded: false });
        }
      }
    }

    for (const literal of literals) {
      if (!literal.css) continue;
      const css = stripCodeComments(literal.css, false);
      if (/\bfont(?:-family)?\s*:|--font-|@font-face\b/i.test(css)) {
        scanCssChunk(css, offset + literal.start + 1, false, evaluateStack, evaluateEmbeddedBinaryRef);
      }
    }

    const nextFontGoogle = /import\s*\{([^}]+)\}\s*from\s*['"]next\/font\/google['"]/g;
    for (const match of script.matchAll(nextFontGoogle)) {
      if (isInsideRanges(match.index, literalRanges)) continue;
      for (const item of match[1].split(',')) {
        const imported = item.split(/\s+as\s+/i)[0].trim();
        if (!imported) continue;
        evaluateStack(imported.replace(/_/g, ' '), offset + match.index, { isEmbedded: true });
      }
    }

    const fontsourceImport = /from\s*['"]@fontsource(?:-variable)?\/([a-z0-9-]+)(?:\/[^'"]*)?['"]|import\s*['"]@fontsource(?:-variable)?\/([a-z0-9-]+)(?:\/[^'"]*)?['"]/gi;
    for (const match of script.matchAll(fontsourceImport)) {
      const pkg = (match[1] ?? match[2] ?? '').replace(/-/g, ' ');
      if (pkg && !isInsideRanges(match.index, literalRanges)) {
        evaluateStack(pkg, offset + match.index, { isEmbedded: true });
      }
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
  } else if (ext === '.dart' || ext === '.kt' || ext === '.kts' || ext === '.java') {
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
      if (result.tier === 'safe') {
        if (hasSameDirFontLicense(item.path)) {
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
      } else if (!hasSameDirFontLicense(item.path, guessedFamily)) {
        flaggedFonts.add(guessedFamily);
        findings.push({
          rule: 'font-unverified-local-binary',
          severity: 'high',
          file: relFile,
          line: 0,
          font: guessedFamily,
          snippet: path.basename(item.path),
          detail: `Bundled font binary "${path.basename(item.path)}" is not in the open-license whitelist and has no verifiable same-directory open font license naming "${guessedFamily}".`,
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
          detail: `Bundled font binary "${path.basename(item.path)}" is named by a same-directory open font license but is not in the built-in whitelist. Confirm commercial terms manually.`,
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
