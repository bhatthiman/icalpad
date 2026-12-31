// Chat replies: Markdown (paragraphs, headings, lists, code, quotes, pipe tables) and LaTeX math.
// Model text is untrusted. parse() splits it into a plain token tree (no DOM, so Node tests can run it);
// render() builds elements from those tokens with createElement and text nodes only, so nothing the model
// writes can become markup. There are no links at all: URLs and [text](url) stay text. The only attributes
// set are fixed ones (class, scope, ol start as a number, text-align from the parser's own enum).
// Formulas are drawn by KaTeX's render(), which builds DOM nodes itself, with trust off and sizes and macro
// expansion capped. KaTeX is not bundled: loadKatex() adds a pinned copy from jsDelivr (with SRI) the first
// time a formula must be drawn. Until it has loaded, or if it cannot load (offline), a formula shows as its
// TeX source, and every formula still waiting is drawn once it arrives.
const ChatFormat = (() => {
'use strict';

const LIMITS = Object.freeze({
  chars: 400000,      // longer replies are cut, with a note
  rows: 200,          // table rows shown; the rest are counted in a note
  cols: 30,           // table columns shown
  tex: 2000,          // longer formulas show as source text
  formulas: 500,      // formulas drawn per reply; the rest show as source text
  quote: 4,           // blockquotes inside blockquotes
  list: 6,            // lists inside lists
  emphasis: 6,        // emphasis inside emphasis
});

// ---------------------------------------------------------------- inline text
// Pass 1 cuts code spans, formulas and backslash escapes out of the text; each stands in the text as a
// placeholder (OPEN index CLOSE), so * or _ inside them is never read as emphasis. These two private-use
// characters, if the model writes them itself, become literal atoms too, so they cannot fake a placeholder.
// Pass 2 finds emphasis in the text with placeholders and puts the atoms back.
const OPEN = '\uE000', CLOSE = '\uE001', HOLE = /\uE000(\d+)\uE001/g, SPECIAL = /[\\`$\uE000\uE001]/g;
const PUNCT = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
const isSpace = c => c === undefined || /\s/.test(c);
const isDigit = c => c !== undefined && c >= '0' && c <= '9';
const isWord = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);

function cut(text) {
  const atoms = [], missing = Object.create(null), n = text.length;
  let s = '', i = 0;
  const hole = a => { s += OPEN + atoms.length + CLOSE; atoms.push(a); };
  // A closing mark not found from one place is not found from any later place: remember, so long replies stay fast.
  const find = (mark, from) => { if (missing[mark]) return -1; const at = text.indexOf(mark, from); if (at < 0) missing[mark] = true; return at; };
  while (i < n) {
    SPECIAL.lastIndex = i;
    const m = SPECIAL.exec(text), j = m ? m.index : n;
    if (j > i) { s += text.slice(i, j); i = j; continue; }
    const c = text[i], d = text[i + 1];
    if (c === OPEN || c === CLOSE) { hole({ type: 'text', text: c }); i++; continue; }
    if (c === '\\') {
      if (d === '(' || d === '[') {                                       // \( … \) inline, \[ … \] display
        const end = find(d === '(' ? '\\)' : '\\]', i + 2);
        const tex = end > i + 2 ? text.slice(i + 2, end).trim() : '';
        if (tex) { hole({ type: 'math', tex, display: d === '[' }); i = end + 2; continue; }
      }
      if (d === '\n') { s += '\n'; i += 2; continue; }                    // backslash at the end of a line: a line break
      if (d !== undefined && PUNCT.indexOf(d) >= 0) { hole({ type: 'text', text: d }); i += 2; continue; }
      s += c; i++; continue;
    }
    if (c === '`') {
      let run = 1; while (text[i + run] === '`') run++;
      if (run <= 32) {
        const fence = '`'.repeat(run);
        let end = find(fence, i + run);
        while (end >= 0 && text[end + run] === '`') { let e = end + run; while (text[e] === '`') e++; end = find(fence, e); }
        if (end >= 0) {
          let body = text.slice(i + run, end).replace(/\n/g, ' ');
          if (body.length > 2 && body[0] === ' ' && body[body.length - 1] === ' ' && body.trim()) body = body.slice(1, -1);
          hole({ type: 'code', text: body }); i = end + run; continue;
        }
      }
      s += text.slice(i, i + run); i += run; continue;
    }
    // c is '$'
    if (d === '$') {
      const end = find('$$', i + 2);
      const tex = end > i + 2 ? text.slice(i + 2, end).trim() : '';
      if (tex) { hole({ type: 'math', tex, display: true }); i = end + 2; continue; }
      s += '$$'; i += 2; continue;
    }
    // Pandoc's rule, so that prices are not read as math: a non-space right after the opening $, a non-space
    // right before the closing $, and no digit right after the closing $. "$5 and $10" stays text.
    if (!isSpace(d)) {
      let end = i + 1;
      while (end < n && !(text[end] === '$' && text[end - 1] !== '\\')) end++;
      if (end < n && !isSpace(text[end - 1]) && !isDigit(text[end + 1])) { hole({ type: 'math', tex: text.slice(i + 1, end), display: false }); i = end + 1; continue; }
    }
    s += '$'; i++;
  }
  return { s, atoms };
}

const MARKS = /[*_~]/g;
const DELIMS = [['**', 'strong'], ['__', 'strong'], ['~~', 'del'], ['*', 'em'], ['_', 'em']];
function opener(s, i) {
  const c = s[i];
  if (c !== '*' && c !== '_' && c !== '~') return null;
  for (const [d, type] of DELIMS) {
    if (!s.startsWith(d, i)) continue;
    const after = s[i + d.length];
    if (isSpace(after)) return null;
    if (d.length === 1 && after === d) continue;                          // "**" was tried first; "***" stays text
    if (d[0] === '_' && isWord(s[i - 1])) return null;                    // snake_case is not emphasis
    return { d, type };
  }
  return null;
}
function closer(s, from, m) {
  const d = m.d;
  for (let j = s.indexOf(d, from + 1); j >= 0; j = s.indexOf(d, j + 1)) {
    if (isSpace(s[j - 1])) continue;
    if (d.length === 1 && (s[j + 1] === d || s[j - 1] === d)) { j++; continue; }   // part of "**", not a single closer
    if (d[0] === '_' && isWord(s[j + d.length])) continue;
    return j;
  }
  return -1;
}
function expand(s, atoms) {
  const out = [];
  let last = 0;
  HOLE.lastIndex = 0;
  for (let m; (m = HOLE.exec(s));) {
    if (m.index > last) out.push({ type: 'text', text: s.slice(last, m.index) });
    const a = atoms[Number(m[1])];
    out.push(a.type === 'math' ? { type: 'math', tex: a.tex, display: a.display } : { type: a.type, text: a.text });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ type: 'text', text: s.slice(last) });
  return out;
}
function merge(tokens) {
  const out = [];
  for (const t of tokens) {
    const prev = out[out.length - 1];
    if (t.type === 'text' && prev && prev.type === 'text') prev.text += t.text;
    else if (t.type !== 'text' || t.text) out.push(t);
  }
  return out;
}
function emphasis(s, atoms, depth) {
  if (depth > LIMITS.emphasis) return merge(expand(s, atoms));
  const out = [], none = Object.create(null);                            // per delimiter: no closer after this place
  let buf = '', i = 0;
  const flush = () => { if (buf) { out.push(...expand(buf, atoms)); buf = ''; } };
  while (i < s.length) {
    const m = opener(s, i);
    if (m) {
      const end = i >= (none[m.d] === undefined ? Infinity : none[m.d]) ? -1 : closer(s, i + m.d.length, m);
      if (end < 0) { if (none[m.d] === undefined || i < none[m.d]) none[m.d] = i; }
      else if (end > i + m.d.length) {
        flush();
        out.push({ type: m.type, children: emphasis(s.slice(i + m.d.length, end), atoms, depth + 1) });
        i = end + m.d.length; continue;
      }
      buf += m.d; i += m.d.length; continue;
    }
    MARKS.lastIndex = i + 1;
    const next = MARKS.exec(s), j = next ? next.index : s.length;
    buf += s.slice(i, j); i = j;
  }
  flush();
  return merge(out);
}
// Newlines left in text become line breaks.
function breaks(tokens) {
  const out = [];
  for (const t of tokens) {
    if (t.type === 'text' && t.text.indexOf('\n') >= 0) {
      t.text.split('\n').forEach((part, k) => { if (k) out.push({ type: 'br' }); if (part) out.push({ type: 'text', text: part }); });
    } else if (t.children) out.push({ type: t.type, children: breaks(t.children) });
    else out.push(t);
  }
  return out;
}
function inline(text) {
  const { s, atoms } = cut(String(text));
  return breaks(emphasis(s, atoms, 0));
}

// ---------------------------------------------------------------- tables
// Splits a row at the pipes that are not escaped; an escaped pipe stands for itself.
function cells(line) {
  let s = line.trim();
  if (s[0] === '|') s = s.slice(1);
  if (s[s.length - 1] === '|' && s[s.length - 2] !== '\\') s = s.slice(0, -1);
  const out = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; }
    else if (s[i] === '|') { out.push(cur.trim()); cur = ''; }
    else cur += s[i];
  }
  out.push(cur.trim());
  return out;
}
const hasPipe = line => /(^|[^\\])\|/.test(line);
function delimiterRow(line) {
  if (!hasPipe(line)) return null;
  const parts = cells(line), align = [];
  for (const p of parts) {
    if (!/^:?-+:?$/.test(p)) return null;
    const l = p[0] === ':', r = p[p.length - 1] === ':';
    align.push(l && r ? 'center' : r ? 'right' : l ? 'left' : null);
  }
  return align;
}
function table(lines, i) {
  if (i + 1 >= lines.length || !hasPipe(lines[i])) return null;
  const align = delimiterRow(lines[i + 1]);
  if (!align) return null;
  const headCells = cells(lines[i]);
  if (headCells.length !== align.length) return null;
  const n = Math.min(align.length, LIMITS.cols);
  const row = c => { const out = []; for (let k = 0; k < n; k++) out.push(inline(k < c.length ? c[k] : '')); return out; };
  const rows = [];
  let j = i + 2, more = 0;
  for (; j < lines.length; j++) {
    const l = lines[j];
    if (!l.trim() || !hasPipe(l) || FENCE.test(l)) break;
    if (rows.length < LIMITS.rows) rows.push(row(cells(l))); else more++;
  }
  return { block: { type: 'table', align: align.slice(0, n), head: row(headCells), rows, moreRows: more, moreCols: align.length - n }, end: j - 1 };
}

// ---------------------------------------------------------------- blocks
const FENCE = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
const CLOSE_FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
const ITEM = /^([ \t]*)([-*+\u2022]|\d{1,9}[.)])[ \t]+(\S.*)$/;
const QUOTE = /^ {0,3}>/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*)$/;
const ENV = /^\\begin\{((?:align|aligned|alignat|equation|gather|gathered|multline|split|cases|array|matrix|bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix)\*?)\}/;

function indentOf(line) {
  let n = 0;
  for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === ' ') n++; else if (c === '\t') n += 4 - (n % 4); else break; }
  return n;
}
function isHr(line) {
  if (indentOf(line) > 3) return false;
  const t = line.replace(/[ \t]/g, '');
  return t.length >= 3 && /^(?:-+|\*+|_+)$/.test(t);
}
function fenceOpen(line) {
  const m = FENCE.exec(line);
  if (!m || (m[2][0] === '`' && m[3].indexOf('`') >= 0)) return null;     // ```a``` on one line is inline code
  return m;
}
function headingText(s) {
  let t = s.trimEnd(), k = t.length;
  while (k > 0 && t[k - 1] === '#') k--;
  if (k < t.length && (k === 0 || t[k - 1] === ' ' || t[k - 1] === '\t')) t = t.slice(0, k).trimEnd();   // closing #s
  return t;
}

function fence(lines, i, m) {
  const indent = m[1].length, mark = m[2], body = [];
  let j = i + 1;
  for (; j < lines.length; j++) {
    const c = CLOSE_FENCE.exec(lines[j]);
    if (c && c[1][0] === mark[0] && c[1].length >= mark.length) break;
    let l = lines[j], k = 0;
    while (k < indent && l[k] === ' ') k++;
    body.push(l.slice(k));
  }
  const lang = m[3].trim().split(/\s/)[0] || '';
  return { block: { type: 'codeblock', lang, text: body.join('\n') }, end: j };   // unclosed: runs to the end
}

// A display formula that opens on line i: $$ … $$, \[ … \] or a bare \begin{align*} … \end{align*}, on one
// line or across lines. `fail` remembers, per closing mark, the line up to which a search already failed.
function displayMath(lines, i, fail) {
  const first = lines[i].trim();
  let close, env = null;
  if (first.startsWith('$$')) close = '$$';
  else if (first.startsWith('\\[')) close = '\\]';
  else { const m = ENV.exec(first); if (!m) return null; env = m[1]; close = '\\end{' + env + '}'; }
  const rest = env ? first : first.slice(2);
  const at = rest.indexOf(close, env ? 7 + env.length : 0);
  const keep = k => (env ? k + close.length : k);                         // an environment keeps its \begin and \end
  if (at >= 0) {
    if (rest.slice(at + close.length).trim()) return null;               // text after it: inline, not a block
    const tex = rest.slice(0, keep(at)).trim();
    return tex ? { tex, end: i } : null;
  }
  if (fail[close] !== undefined && fail[close] > i) return null;
  const body = [rest];
  for (let j = i + 1; j < lines.length; j++) {
    if (FENCE.test(lines[j])) { fail[close] = j; return null; }
    const k = lines[j].indexOf(close);
    if (k >= 0) {
      if (lines[j].slice(k + close.length).trim()) { fail[close] = j; return null; }
      body.push(lines[j].slice(0, keep(k)));
      const tex = body.join('\n').trim();
      return tex ? { tex, end: j } : null;
    }
    body.push(lines[j]);
  }
  fail[close] = lines.length;                                            // never closed: stays text
  return null;
}

function quote(lines, i, depth) {
  const inner = [];
  let j = i;
  while (j < lines.length && QUOTE.test(lines[j])) { inner.push(lines[j].replace(/^ {0,3}>[ \t]?/, '')); j++; }
  const children = depth < LIMITS.quote ? blocks(inner, depth + 1) : [{ type: 'paragraph', children: inline(inner.join('\n')) }];
  return { block: { type: 'blockquote', children }, end: j - 1 };
}

function listItem(line) {
  const m = ITEM.exec(line);
  if (!m || isHr(line)) return null;
  const ordered = isDigit(m[2][0]);
  return { indent: indentOf(m[1]), ordered, num: ordered ? parseInt(m[2], 10) : 0, text: m[3] };
}
const newList = it => (it.ordered ? { type: 'list', ordered: true, start: it.num, items: [] } : { type: 'list', ordered: false, items: [] });
function finishList(list) {
  list.items = list.items.map(it => {
    const item = { type: 'item', children: inline(it.raw.trim()) };
    if (it.lists) item.lists = it.lists.map(finishList);
    return item;
  });
  return list;
}
// One list, with lists inside its items (by indentation). A list of the other kind at the same level ends it.
function list(lines, i) {
  const first = listItem(lines[i]), root = newList(first), stack = [{ indent: first.indent, list: root }];
  let j = i, last = null;
  for (; j < lines.length; j++) {
    const line = lines[j];
    if (!line.trim()) {                                                  // blank lines: the list goes on if an item or an indented line follows
      let k = j + 1;
      while (k < lines.length && !lines[k].trim()) k++;
      if (k < lines.length) {
        const it = listItem(lines[k]);
        if (it ? it.indent >= stack[0].indent + 2 || it.ordered === root.ordered : indentOf(lines[k]) >= 2 && !FENCE.test(lines[k])) { j = k - 1; continue; }
      }
      break;
    }
    const it = listItem(line);
    if (it) {
      while (stack.length > 1 && it.indent < stack[stack.length - 1].indent) stack.pop();
      let top = stack[stack.length - 1];
      if (it.indent >= top.indent + 2 && last && stack.length < LIMITS.list) {
        const parent = top.list.items[top.list.items.length - 1], subs = parent.lists || (parent.lists = []);
        let sub = subs[subs.length - 1];
        if (!sub || sub.ordered !== it.ordered) { sub = newList(it); subs.push(sub); }
        stack.push(top = { indent: it.indent, list: sub });
      } else if (top.list.ordered !== it.ordered) {
        if (stack.length === 1) break;                                    // a new list of the other kind
        const parent = stack[stack.length - 2].list.items[stack[stack.length - 2].list.items.length - 1];
        const sub = newList(it);
        parent.lists.push(sub);
        stack[stack.length - 1] = top = { indent: it.indent, list: sub };
      }
      last = { type: 'item', raw: it.text };
      top.list.items.push(last);
      continue;
    }
    if (last && indentOf(line) >= 2 && !FENCE.test(line)) { last.raw += '\n' + line.trim(); continue; }   // the item goes on
    break;
  }
  return { block: finishList(root), end: j - 1 };
}

function blocks(lines, depth) {
  const out = [], fail = Object.create(null);
  let para = [];
  const flush = () => { if (para.length) { out.push({ type: 'paragraph', children: inline(para.join('\n')) }); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }
    const f = fenceOpen(line);
    if (f) { flush(); const r = fence(lines, i, f); out.push(r.block); i = r.end; continue; }
    const dm = displayMath(lines, i, fail);
    if (dm) { flush(); out.push({ type: 'displaymath', tex: dm.tex }); i = dm.end; continue; }
    const t = table(lines, i);
    if (t) { flush(); out.push(t.block); i = t.end; continue; }
    if (isHr(line)) { flush(); out.push({ type: 'hr' }); continue; }
    const h = HEADING.exec(line);
    if (h) {
      const text = headingText(h[2]);
      if (text) { flush(); out.push({ type: 'heading', level: Math.min(3, h[1].length), children: inline(text) }); continue; }
    }
    if (QUOTE.test(line)) { flush(); const q = quote(lines, i, depth); out.push(q.block); i = q.end; continue; }
    if (listItem(line)) { flush(); const l = list(lines, i); out.push(l.block); i = l.end; continue; }
    para.push(line.trim());
  }
  flush();
  return out;
}

/** Model text to a plain token tree. Never throws. */
function parse(text) {
  let src = '', dropped = 0;
  try {
    src = typeof text === 'string' ? text : text == null ? '' : String(text);
    if (src.length > LIMITS.chars) { dropped = src.length - LIMITS.chars; src = src.slice(0, LIMITS.chars); }
    const out = blocks(src.replace(/\r\n?/g, '\n').split('\n'), 0);
    if (dropped) out.push({ type: 'note', text: `\u2026 ${dropped.toLocaleString('en-US')} more characters not shown` });
    return out;
  } catch (e) {
    return [{ type: 'paragraph', children: [{ type: 'text', text: src }] }];
  }
}

// ---------------------------------------------------------------- KaTeX
const CDN = 'https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/';
const KATEX = Object.freeze({
  version: '0.16.47',
  js: CDN + 'katex.min.js',
  css: CDN + 'katex.min.css',
  jsIntegrity: 'sha384-CwjPRVHTvLiMBFjEoij+QZViMV5rhTOIp7CJzl24JEqpRDA1sJFHVXXLURktbYYp',
  cssIntegrity: 'sha384-nH0MfJ44wi1dd7w6jinlyBgljjS8EJAh2JBoRad8a3VDw2K69vfaaqm4WnR+gXtA',
});
const RETRY_MS = 30000;
let katex = null, loading = null, failedAt = -Infinity, selfLoading = false;
const pending = new Map();       // container -> formula elements waiting for KaTeX
const source = new WeakMap();    // formula element -> { tex, display, block, big }
const drawn = new Map();         // drawn formulas, reused (cloned) when the same formula comes again, e.g. while a reply streams in
const DRAWN_MAX = 400;

const usable = k => !!k && typeof k.render === 'function';
function current() {
  if (!katex && !selfLoading && typeof window !== 'undefined' && usable(window.katex)) katex = window.katex;
  return katex;
}
/** Use this KaTeX object (anything with render(tex, element, options)); draws the formulas waiting. */
function setKatex(k) {
  if (!usable(k)) return false;
  katex = k;
  drawPending();
  return true;
}
function drawPending() {
  const k = current();
  if (!k) return;
  const lists = Array.from(pending.values());
  pending.clear();
  for (const list of lists) for (const f of list) draw(f, k);
}
/** Loads KaTeX (script and stylesheet, pinned version, SRI) once; resolves with it. Rejects if it cannot load. */
function loadKatex() {
  const have = current();
  if (have) { drawPending(); return Promise.resolve(have); }
  if (loading) return loading;
  if (typeof document === 'undefined' || !document.createElement) return Promise.reject(new Error('KaTeX can only be loaded in a browser page'));
  const head = document.head || document.documentElement;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = KATEX.css; link.integrity = KATEX.cssIntegrity; link.crossOrigin = 'anonymous'; link.referrerPolicy = 'no-referrer';
  const script = document.createElement('script');
  script.src = KATEX.js; script.integrity = KATEX.jsIntegrity; script.crossOrigin = 'anonymous'; script.referrerPolicy = 'no-referrer'; script.async = true;
  const add = (node, what) => new Promise((resolve, reject) => {
    node.onload = () => resolve();
    node.onerror = () => reject(new Error('Could not load the KaTeX ' + what + ' (offline, blocked, or the file did not match its checksum)'));
    head.appendChild(node);
  });
  selfLoading = true;
  loading = Promise.all([add(link, 'stylesheet'), add(script, 'script')]).then(() => {
    selfLoading = false;
    const k = typeof window !== 'undefined' ? window.katex : null;
    if (!usable(k)) throw new Error('KaTeX loaded but did not start');
    katex = k;
    drawPending();
    return k;
  }).catch(err => {
    // Without its stylesheet KaTeX shows every formula twice; keep the source text instead and try again later.
    selfLoading = false; loading = null; failedAt = Date.now();
    if (!katex && typeof window !== 'undefined' && window.katex) { try { delete window.katex; } catch (e) { window.katex = undefined; } }
    link.remove(); script.remove();
    throw err;
  });
  return loading;
}
function request() {
  if (loading || current() || Date.now() - failedAt < RETRY_MS) return;
  loadKatex().catch(() => { /* formulas stay as their source text */ });
}

const KATEX_OPTIONS = display => ({ displayMode: display, throwOnError: false, trust: false, strict: 'ignore', maxSize: 20, maxExpand: 200 });
function draw(f, k) {
  const m = source.get(f);
  if (!m) return;
  source.delete(f);
  try {
    const key = (m.display ? 'D' : m.big ? 'B' : 'I') + m.tex;
    let shape = drawn.get(key);
    if (shape) drawn.delete(key);
    else { shape = document.createElement('span'); k.render(m.big ? '\\displaystyle ' + m.tex : m.tex, shape, KATEX_OPTIONS(m.display)); }
    drawn.set(key, shape);
    if (drawn.size > DRAWN_MAX) drawn.delete(drawn.keys().next().value);
    const copy = document.createDocumentFragment();
    for (let c = shape.firstChild; c; c = c.nextSibling) copy.appendChild(c.cloneNode(true));
    f.textContent = '';
    f.appendChild(copy);
    f.className = 'cf-math' + (m.block ? ' cf-display' : m.display ? ' cf-dmath' : '');
  } catch (e) {
    f.textContent = m.tex;                                                // stays as its TeX source
  }
}

// ---------------------------------------------------------------- DOM
const ALIGN = Object.freeze(Object.assign(Object.create(null), { left: 'left', center: 'center', right: 'right' }));   // the parser's enum, nothing else
function node(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }
function textNode(tag, cls, text) { const e = node(tag, cls); e.textContent = text; return e; }

function formula(tex, display, block, ctx) {
  const f = textNode(block ? 'div' : 'span', 'cf-math-src' + (block ? ' cf-display' : display ? ' cf-dmath' : ''), tex);
  if (tex.length > LIMITS.tex || ++ctx.count > LIMITS.formulas) return f;   // too long or too many: source only
  source.set(f, { tex, display, block, big: !!ctx.cell && !display });   // in a table cell: full-size fractions
  const k = current();
  if (k) draw(f, k); else ctx.waiting.push(f);
  return f;
}
function inlines(tokens, parent, ctx) {
  for (const t of tokens) {
    switch (t.type) {
      case 'text': parent.appendChild(document.createTextNode(t.text)); break;
      case 'br': parent.appendChild(node('br')); break;
      case 'code': parent.appendChild(textNode('code', '', t.text)); break;
      case 'math': parent.appendChild(formula(t.tex, !!t.display, false, ctx)); break;
      case 'strong': case 'em': case 'del': { const e = node(t.type); inlines(t.children, e, ctx); parent.appendChild(e); break; }
      default: if (typeof t.text === 'string') parent.appendChild(document.createTextNode(t.text));
    }
  }
}
// Letters a cell shows, not counting formulas: short cells (numbers, units, names) stay on one line and the
// table scrolls sideways if it must; long text wraps.
const letters = tokens => tokens.reduce((n, t) => n + (t.children ? letters(t.children) : t.type === 'math' ? 0 : (t.text || '').length), 0);
function tableNode(b, ctx) {
  const wrap = node('div', 'cf-table'), tbl = node('table');
  const cell = (tag, tokens, j) => {
    const c = node(tag, letters(tokens) > 28 ? 'cf-wrap' : '');
    if (tag === 'th') c.setAttribute('scope', 'col');
    const a = ALIGN[b.align[j]];
    if (a) c.style.textAlign = a;
    ctx.cell = true;
    inlines(tokens, c, ctx);
    ctx.cell = false;
    return c;
  };
  const thead = node('thead'), hr = node('tr');
  b.head.forEach((tokens, j) => hr.appendChild(cell('th', tokens, j)));
  thead.appendChild(hr); tbl.appendChild(thead);
  if (b.rows.length) {
    const tbody = node('tbody');
    for (const r of b.rows) { const tr = node('tr'); r.forEach((tokens, j) => tr.appendChild(cell('td', tokens, j))); tbody.appendChild(tr); }
    tbl.appendChild(tbody);
  }
  wrap.appendChild(tbl);
  if (!b.moreRows && !b.moreCols) return wrap;
  const box = document.createDocumentFragment(), bits = [];
  if (b.moreRows) bits.push(`${b.moreRows.toLocaleString('en-US')} more ${b.moreRows === 1 ? 'row' : 'rows'}`);
  if (b.moreCols) bits.push(`${b.moreCols.toLocaleString('en-US')} more ${b.moreCols === 1 ? 'column' : 'columns'}`);
  box.appendChild(wrap);
  box.appendChild(textNode('p', 'cf-note', `\u2026 ${bits.join(' and ')} not shown`));
  return box;
}
function listNode(b, ctx) {
  const l = node(b.ordered ? 'ol' : 'ul');
  if (b.ordered && b.start !== 1 && Number.isFinite(b.start)) l.start = b.start;
  for (const item of b.items) {
    const li = node('li');
    inlines(item.children, li, ctx);
    if (item.lists) for (const sub of item.lists) li.appendChild(listNode(sub, ctx));
    l.appendChild(li);
  }
  return l;
}
function blockNode(b, ctx) {
  switch (b.type) {
    case 'heading': { const h = node('h' + Math.max(1, Math.min(3, b.level | 0))); inlines(b.children, h, ctx); return h; }
    case 'list': return listNode(b, ctx);
    case 'codeblock': return textNode('pre', 'cf-pre', b.text);
    case 'blockquote': { const q = node('blockquote'); for (const c of b.children) q.appendChild(blockNode(c, ctx)); return q; }
    case 'table': return tableNode(b, ctx);
    case 'displaymath': return formula(b.tex, true, true, ctx);
    case 'hr': return node('hr');
    case 'note': return textNode('p', 'cf-note', b.text);
    default: { const p = node('p'); inlines(b.children || [], p, ctx); return p; }
  }
}

/** Empties `el`, adds class cf and draws the reply in it. Never throws. Returns el. */
function render(text, el) {
  if (!el || typeof el.appendChild !== 'function') return el;
  try {
    pending.delete(el);
    el.textContent = '';
    el.classList.add('cf');
    const ctx = { count: 0, waiting: [], cell: false }, frag = document.createDocumentFragment();
    for (const b of parse(text)) frag.appendChild(blockNode(b, ctx));
    el.appendChild(frag);
    if (ctx.waiting.length) {
      pending.set(el, ctx.waiting);
      while (pending.size > 300) pending.delete(pending.keys().next().value);
      request();
    }
  } catch (e) {
    try { el.textContent = typeof text === 'string' ? text : ''; } catch (e2) { /* nothing more to do */ }
  }
  return el;
}

return { parse, render, loadKatex, setKatex, inline, LIMITS, KATEX };
})();
if (typeof module !== 'undefined') module.exports = ChatFormat;
