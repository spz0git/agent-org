// A small YAML reader for the plugin's own files: specialties, lenses and org files, including
// Agent Org's org files. It reads block maps and lists, `|` / `|-` / `>` block scalars, one-line
// flow lists and maps, quoted and plain scalars, and comments. Anything else is an error, never a
// guess. The plugin ships no dependencies, so it cannot use a YAML package; a test compares this
// reader with the `yaml` package on every file in the library and in agent-org's orgs/.

export class YamlError extends Error {}

/** Parses `text`; returns the value (an object, a list, a scalar, or null for an empty file). */
export function parseYaml(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((raw, i) => ({ raw, no: i + 1 }));
  const st = { lines, i: 0 };
  skipBlank(st);
  if (st.i >= lines.length) return null;
  if (/^---\s*$/.test(lines[st.i].raw)) { st.i++; skipBlank(st); }
  if (st.i >= lines.length) return null;
  const value = parseBlock(st, indentOf(lines[st.i].raw));
  skipBlank(st);
  if (st.i < lines.length) fail(lines[st.i], 'unexpected indentation');
  return value;
}

function fail(line, msg) {
  throw new YamlError(`line ${line.no}: ${msg}`);
}

function indentOf(raw) {
  return raw.length - raw.trimStart().length;
}

function isBlank(raw) {
  const t = raw.trim();
  return t === '' || t.startsWith('#');
}

function skipBlank(st) {
  while (st.i < st.lines.length && isBlank(st.lines[st.i].raw)) st.i++;
}

/** Removes a trailing comment outside quotes. */
function stripComment(s) {
  let q = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (q) {
      if (c === '\\' && q === '"') k++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      if (k === 0 || /[\s:[{,]/.test(s[k - 1])) q = c;
    } else if (c === '#' && (k === 0 || /\s/.test(s[k - 1]))) {
      return s.slice(0, k).trimEnd();
    }
  }
  return s.trimEnd();
}

function parseBlock(st, indent) {
  const first = st.lines[st.i];
  const body = first.raw.slice(indent);
  if (body === '-' || body.startsWith('- ')) return parseSeq(st, indent);
  return parseMap(st, indent);
}

/** Finds `key: ` at the top level of a line (not inside quotes); returns [key, rest] or null. */
function splitKey(s) {
  let k = 0;
  let key;
  if (s[0] === '"' || s[0] === "'") {
    const end = closingQuote(s, 0);
    if (end < 0) return null;
    key = unquote(s.slice(0, end + 1));
    k = end + 1;
    if (s[k] !== ':') return null;
  } else {
    const m = /^([^:#[\]{},][^:]*?):(?=\s|$)/.exec(s);
    if (!m) return null;
    key = m[1].trim();
    k = m[0].length - 1;
  }
  return [key, s.slice(k + 1).trim()];
}

function parseMap(st, indent) {
  const out = {};
  while (st.i < st.lines.length) {
    skipBlank(st);
    if (st.i >= st.lines.length) break;
    const line = st.lines[st.i];
    const ind = indentOf(line.raw);
    if (ind < indent) break;
    if (ind > indent) fail(line, 'unexpected indentation');
    const text = stripComment(line.raw.slice(indent));
    if (text.startsWith('- ') || text === '-') break;
    const kv = splitKey(text);
    if (!kv) fail(line, `expected "key: value", got "${text}"`);
    const [key, rest] = kv;
    if (Object.prototype.hasOwnProperty.call(out, key)) fail(line, `duplicate key "${key}"`);
    st.i++;
    out[key] = parseValue(st, rest, indent, line);
  }
  return out;
}

function parseSeq(st, indent) {
  const out = [];
  while (st.i < st.lines.length) {
    skipBlank(st);
    if (st.i >= st.lines.length) break;
    const line = st.lines[st.i];
    const ind = indentOf(line.raw);
    if (ind < indent) break;
    if (ind > indent) fail(line, 'unexpected indentation');
    const text = line.raw.slice(indent);
    if (!(text === '-' || text.startsWith('- '))) break;
    const content = stripComment(text.slice(1)).trim();
    if (content === '') {
      st.i++;
      out.push(nestedOrNull(st, indent, false));
    } else if (!/^[[{]/.test(content) && splitKey(content)) {
      // A map that starts on the dash line: treat the dash as indentation.
      const itemIndent = indent + (text.length - text.slice(1).trimStart().length);
      st.lines[st.i] = { raw: ' '.repeat(itemIndent) + text.slice(itemIndent - indent), no: line.no };
      out.push(parseMap(st, itemIndent));
    } else {
      st.i++;
      out.push(parseInline(content, line));
    }
  }
  return out;
}

/** The value after `key:` (or a dash), which may continue on the following lines. */
function parseValue(st, rest, indent, line) {
  if (rest === '') return nestedOrNull(st, indent, true);
  if (/^[|>][-+]?$/.test(rest)) return blockScalar(st, indent, rest);
  return parseInline(rest, line);
}

function nestedOrNull(st, indent, allowSameIndentSeq) {
  const save = st.i;
  skipBlank(st);
  if (st.i >= st.lines.length) return null;
  const next = st.lines[st.i];
  const ind = indentOf(next.raw);
  const body = next.raw.slice(ind);
  if (ind > indent) return parseBlock(st, ind);
  if (allowSameIndentSeq && ind === indent && (body === '-' || body.startsWith('- '))) return parseSeq(st, ind);
  st.i = save;
  return null;
}

function blockScalar(st, indent, header) {
  const fold = header[0] === '>';
  const chomp = header[1] || '';
  const collected = [];
  let blockIndent = null;
  while (st.i < st.lines.length) {
    const { raw } = st.lines[st.i];
    if (raw.trim() === '') { collected.push(''); st.i++; continue; }
    const ind = indentOf(raw);
    if (ind <= indent) break;
    if (blockIndent === null) blockIndent = ind;
    if (ind < blockIndent) break;
    collected.push(raw.slice(blockIndent));
    st.i++;
  }
  // Trailing blank lines belong to the chomping, not the text.
  let trailing = 0;
  while (collected.length && collected[collected.length - 1] === '') { collected.pop(); trailing++; }
  let text;
  if (fold) {
    text = '';
    for (let k = 0; k < collected.length; k++) {
      const l = collected[k];
      if (k === 0) text = l;
      else if (l === '' || collected[k - 1] === '' || /^\s/.test(l) || /^\s/.test(collected[k - 1])) text += '\n' + l;
      else text += ' ' + l;
    }
    text = text.replace(/\n(?=\n)/g, '\n');
  } else {
    text = collected.join('\n');
  }
  if (collected.length === 0) return '';
  if (chomp === '-') return text;
  if (chomp === '+') return text + '\n'.repeat(trailing + 1);
  return text + '\n';
}

function closingQuote(s, start) {
  const q = s[start];
  for (let k = start + 1; k < s.length; k++) {
    if (q === '"' && s[k] === '\\') { k++; continue; }
    if (s[k] === q) {
      if (q === "'" && s[k + 1] === "'") { k++; continue; }
      return k;
    }
  }
  return -1;
}

function unquote(s) {
  if (s[0] === "'") return s.slice(1, -1).replace(/''/g, "'");
  return JSON.parse(s.replace(/\\'/g, "'").replace(/\t/g, '\\t'));
}

function scalar(s) {
  const t = s.trim();
  if (t === '' || t === '~' || t === 'null' || t === 'Null' || t === 'NULL') return null;
  if (/^(true|True|TRUE)$/.test(t)) return true;
  if (/^(false|False|FALSE)$/.test(t)) return false;
  if (/^[-+]?(0|[1-9][0-9_]*)$/.test(t)) return Number(t.replace(/_/g, ''));
  if (/^[-+]?(\d[\d_]*)?\.\d+([eE][-+]?\d+)?$/.test(t) || /^[-+]?\d[\d_]*(\.\d*)?[eE][-+]?\d+$/.test(t)) return Number(t.replace(/_/g, ''));
  return t;
}

/** A value on one line: a quoted string, a flow list or map, or a plain scalar. */
function parseInline(s, line) {
  const t = s.trim();
  if (t[0] === '"' || t[0] === "'") {
    const end = closingQuote(t, 0);
    if (end < 0) fail(line, 'unclosed quote (a string over several lines is not supported)');
    if (t.slice(end + 1).trim() !== '') fail(line, `text after a quoted string: "${t}"`);
    return unquote(t.slice(0, end + 1));
  }
  if (t[0] === '[' || t[0] === '{') {
    const p = { s: t, k: 0, line };
    const v = flowValue(p);
    flowSpace(p);
    if (p.k !== t.length) fail(line, `text after a flow value: "${t}"`);
    return v;
  }
  if (/^[&*!|>%@`]/.test(t)) fail(line, `unsupported YAML: "${t}"`);
  return scalar(t);
}

function flowSpace(p) {
  while (p.k < p.s.length && /\s/.test(p.s[p.k])) p.k++;
}

function flowValue(p) {
  flowSpace(p);
  const c = p.s[p.k];
  if (c === '[') {
    p.k++;
    const out = [];
    flowSpace(p);
    if (p.s[p.k] === ']') { p.k++; return out; }
    for (;;) {
      out.push(flowValue(p));
      flowSpace(p);
      if (p.s[p.k] === ',') { p.k++; flowSpace(p); if (p.s[p.k] === ']') { p.k++; return out; } continue; }
      if (p.s[p.k] === ']') { p.k++; return out; }
      fail(p.line, `bad flow list: "${p.s}"`);
    }
  }
  if (c === '{') {
    p.k++;
    const out = {};
    flowSpace(p);
    if (p.s[p.k] === '}') { p.k++; return out; }
    for (;;) {
      flowSpace(p);
      const key = flowScalar(p, true);
      flowSpace(p);
      if (p.s[p.k] !== ':') fail(p.line, `bad flow map: "${p.s}"`);
      p.k++;
      out[String(key)] = flowValue(p);
      flowSpace(p);
      if (p.s[p.k] === ',') { p.k++; flowSpace(p); if (p.s[p.k] === '}') { p.k++; return out; } continue; }
      if (p.s[p.k] === '}') { p.k++; return out; }
      fail(p.line, `bad flow map: "${p.s}"`);
    }
  }
  return flowScalar(p, false);
}

function flowScalar(p, isKey) {
  flowSpace(p);
  const c = p.s[p.k];
  if (c === '"' || c === "'") {
    const end = closingQuote(p.s, p.k);
    if (end < 0) fail(p.line, 'unclosed quote');
    const v = unquote(p.s.slice(p.k, end + 1));
    p.k = end + 1;
    return v;
  }
  let k = p.k;
  while (k < p.s.length && !/[,\]}]/.test(p.s[k]) && !(p.s[k] === ':' && (isKey || /\s/.test(p.s[k + 1] ?? ' ')))) k++;
  const raw = p.s.slice(p.k, k);
  p.k = k;
  return isKey ? raw.trim() : scalar(raw);
}

/** Writes a value as YAML the reader above can read back: used for files the plugin saves. */
export function toYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return `${pad}[]\n`;
    return value.map((v) => {
      if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) {
        const inner = toYaml(v, indent + 2);
        return `${pad}- ${inner.slice(indent + 2)}`;
      }
      return `${pad}- ${inlineScalar(v, indent + 2).trimStart()}`;
    }).join('');
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => {
      if (v && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length)) return `${pad}${k}:\n${toYaml(v, indent + 2)}`;
      return `${pad}${k}: ${inlineScalar(v, indent + 2).trimStart()}`;
    }).join('');
  }
  return `${pad}${inlineScalar(value, indent)}`;
}

function inlineScalar(v, indent) {
  if (v === null || v === undefined) return 'null\n';
  if (Array.isArray(v)) return '[]\n';
  if (typeof v === 'object') return '{}\n';
  if (typeof v !== 'string') return `${String(v)}\n`;
  if (v.includes('\n')) {
    const pad = ' '.repeat(indent);
    const body = v.replace(/\n$/, '').split('\n').map((l) => (l === '' ? '' : pad + l)).join('\n');
    return `|${v.endsWith('\n') ? '' : '-'}\n${body}\n`;
  }
  if (v === '' || /^[\s]|[\s]$|^[-?:,[\]{}#&*!|>'"%@`]|: | #|^(true|false|null|~|yes|no|on|off)$/i.test(v) || scalar(v) !== v) return `${JSON.stringify(v)}\n`;
  return `${v}\n`;
}
