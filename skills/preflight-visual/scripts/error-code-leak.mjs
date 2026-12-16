const RULE = 'raw-error-code-leak';
const ERROR_CODE = /^(?:ERR_[A-Z0-9_]+|[A-Z][A-Z0-9_]*_(?:UNAVAILABLE|FAILED|FAILURE|TIMEOUT|DENIED|INVALID|EXCEEDED|ERROR|REFUSED|REJECTED|EXPIRED|NOT_FOUND))$/;
const PROMPT = /(?:(?:toast|message|notification)\s*\??\.\s*(?:error|warning|warn|info|success)|toast|(?:window\s*\??\.\s*)?alert)\s*(?:\?\.\s*)?\(/y;
const TRIVIA = /(?:\s|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)*/y;
const MEMBER_PATH = /[$\p{ID_Continue}\u200c\u200d]+(?:\s*\??\.\s*[$\p{ID_Continue}\u200c\u200d]+)+/uy;
const ERROR_PROPERTY = /(?:^|\.)(?:err|error)\??\.code$|\.errorCode$/;

function skipTrivia(source, index) {
  TRIVIA.lastIndex = index;
  TRIVIA.test(source);
  return TRIVIA.lastIndex;
}

// A raw value must occupy the entire JSX expression or first prompt argument.
// Requiring the delimiter rules out comparisons, lookups, calls and concatenation.
function directValue(source, start, delimiters, skipQuoted) {
  let index = skipTrivia(source, start);
  let groups = 0;
  while (source[index] === '(') {
    groups += 1;
    index = skipTrivia(source, index + 1);
  }
  let end, literal, property;
  const quote = source[index];
  if (quote === '"' || quote === "'" || quote === '`') {
    end = skipQuoted(source, index, true);
    if (source[end - 1] !== quote) return null;
    literal = source.slice(index + 1, end - 1);
    if (quote === '`' && literal.includes('${')) return null;
  } else {
    MEMBER_PATH.lastIndex = index;
    property = MEMBER_PATH.exec(source)?.[0].replace(/\s/g, '');
    if (!property || !ERROR_PROPERTY.test(property)) return null;
    end = MEMBER_PATH.lastIndex;
  }
  end = skipTrivia(source, end);
  while (groups > 0 && source[end] === ')') {
    groups -= 1;
    end = skipTrivia(source, end + 1);
  }
  if (groups || !delimiters.includes(source[end])) return null;
  return { index, literal, property };
}

// The markup/script walker supplies only real text, JSX children and executable identifiers.
// Keep the original offsets so findings use the scanner's shared line and snippet mapper.
export function createErrorCodeCheck(source, ext, skipQuoted) {
  const findings = [];
  let excludedDepth = 0;

  function visibleText(start, text) {
    for (const match of text.matchAll(/\b[A-Z][A-Z0-9_]*\b/g)) {
      if (!ERROR_CODE.test(match[0])) continue;
      findings.push({
        index: start + match.index, rule: RULE, severity: 'medium',
        detail: `"${match[0]}" appears in visible text. Verify that this internal error code is intended for users.`,
      });
    }
  }

  function onIdentifier(index, preceding) {
    if (excludedDepth || source[preceding - 1] === '.') return;
    PROMPT.lastIndex = index;
    const call = PROMPT.exec(source);
    if (!call) return;
    const value = directValue(source, PROMPT.lastIndex, ',)', skipQuoted);
    if (!value || (value.literal !== undefined && !ERROR_CODE.test(value.literal))) return;
    const api = call[0].slice(0, -1).replace(/\s/g, '');
    const argument = value.property ?? JSON.stringify(value.literal);
    findings.push({
      index, rule: RULE, severity: 'high',
      detail: `${api}(${argument}) exposes a raw error code. Map it to a user-facing message.`,
    });
  }

  return {
    findings,
    onIdentifier,
    onTag({ name, isComponent, closing, selfClosing }) {
      if (isComponent || selfClosing || !/^(?:code|pre|script|style|title)$/.test(name)) return;
      excludedDepth = Math.max(0, excludedDepth + (closing ? -1 : 1));
    },
    onText(start, end) {
      if (excludedDepth || ext === '.xml') return;
      visibleText(start, source.slice(start, end));
    },
    onChildExpression(start) {
      if (excludedDepth) return;
      const value = directValue(source, start, '}', skipQuoted);
      if (!value) return;
      if (value.literal !== undefined) return visibleText(value.index + 1, value.literal);
      findings.push({
        index: value.index, rule: RULE, severity: 'high',
        detail: `{${value.property}} renders a raw error code. Map it to a user-facing message.`,
      });
    },
  };
}
