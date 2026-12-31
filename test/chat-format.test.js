// Tests for the chat reply formatter (tables, math, lists, code; untrusted text stays text): node test/chat-format.test.js
const fs = require('fs'), path = require('path');
const CF = require('../src/72-chat-format.js');
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) pass++; else { fail++; console.log('FAIL ' + label + (extra !== undefined ? '\n   ' + JSON.stringify(extra).slice(0, 600) : '')); } };
// Deep equality that ignores key order.
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => (o[k] = canon(v[k]), o), {}) : v;
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const eq = (got, want, label) => ok(same(got, want), label, { got, want });
const T = text => ({ type: 'text', text });
const M = (tex, display = false) => ({ type: 'math', tex, display });
const P = (...children) => ({ type: 'paragraph', children });
const parse = CF.parse, inline = CF.inline;
const kinds = text => parse(text).map(b => b.type);
/** Every inline token, nested ones included, of every block, list item and table cell. */
function allInline(blocks) {
  const out = [];
  const walk = ts => { for (const t of ts) { out.push(t); if (t.children) walk(t.children); } };
  const blk = bs => {
    for (const b of bs) {
      if (b.type === 'table') { b.head.forEach(walk); b.rows.forEach(r => r.forEach(walk)); }
      else if (b.type === 'list') b.items.forEach(it => { walk(it.children); if (it.lists) blk(it.lists); });
      else if (b.type === 'blockquote') blk(b.children);
      else if (b.children) walk(b.children);
    }
  };
  blk(blocks);
  return out;
}
const tableOf = text => { const b = parse(text).find(x => x.type === 'table'); if (!b) throw new Error('no table in ' + JSON.stringify(text)); return b; };

// ---------- tables ----------
{
  const t = tableOf('| Quantity | Value | Unit |\n|:---|---:|:-:|\n| Moment | 90 | kN·m |\n| Shear | 60 | kN |');
  eq(t.align, ['left', 'right', 'center'], 'table: alignment from :---, ---:, :-:');
  eq(t.head, [[T('Quantity')], [T('Value')], [T('Unit')]], 'table: header cells');
  eq(t.rows, [[[T('Moment')], [T('90')], [T('kN·m')]], [[T('Shear')], [T('60')], [T('kN')]]], 'table: body rows');
  eq(tableOf('a | b\n--- | ---\n1 | 2').align, [null, null], 'table: outer pipes optional, no alignment');
  eq(tableOf('| a | b |\n| :---: | ---: |').rows, [], 'table: header only');
  const f = tableOf('| Item | Formula |\n|---|---|\n| **Max moment** | $\\frac{wL^2}{8}$ |\n| `fe.beam` | *n/a* |');
  eq(f.rows[0], [[{ type: 'strong', children: [T('Max moment')] }], [M('\\frac{wL^2}{8}')]], 'table: bold and inline math in cells');
  eq(f.rows[1], [[{ type: 'code', text: 'fe.beam' }], [{ type: 'em', children: [T('n/a')] }]], 'table: code and italic in cells');
  const e = tableOf('| a | b | c |\n|---|---|---|\n| x \\| y | 2 |\n| 1 | 2 | 3 | 4 |');
  eq(e.rows[0], [[T('x | y')], [T('2')], []], 'table: escaped pipe stays in the cell; short row padded');
  eq(e.rows[1].length, 3, 'table: extra cells dropped');
  eq(tableOf('| a | b |\n|---|---|\n| `x \\| y` | 1 |').rows[0][0], [{ type: 'code', text: 'x | y' }], 'table: escaped pipe inside code');
  const b = parse('The results:\n| Case | Value |\n|---|---|\n| A | 1 |\nThat is all.\n\n| B | 2 |');
  eq(b.map(x => x.type), ['paragraph', 'table', 'paragraph', 'paragraph'], 'table: starts after a paragraph line, ends at a line without pipes');
  eq(b[1].rows.length, 1, 'table: one row');
  eq(kinds('Use a | b to join them.'), ['paragraph'], 'no table: a single pipe in text');
  eq(kinds('| a | b |\n| c | d |'), ['paragraph'], 'no table: no delimiter row');
  eq(kinds('| a | b |\n|---|'), ['paragraph'], 'no table: column counts differ');
  eq(kinds('a | b\n--- | -x-'), ['paragraph'], 'no table: bad delimiter cell');
  eq(kinds('Heading\n---'), ['paragraph', 'hr'], 'no table: setext-like line is a rule');
  eq(kinds('```\n| a | b |\n|---|---|\n```'), ['codeblock'], 'no table inside a code fence');
  // limits
  const many = '| n | sq |\n|--:|--:|\n' + Array.from({ length: 250 }, (_, k) => `| ${k} | ${k * k} |`).join('\n');
  const big = tableOf(many);
  ok(big.rows.length === CF.LIMITS.rows && big.moreRows === 50, 'table: rows capped, the rest counted', { rows: big.rows.length, more: big.moreRows });
  const wide = tableOf('|' + Array.from({ length: 40 }, (_, k) => ' c' + k + ' ').join('|') + '|\n|' + '---|'.repeat(40) + '\n|' + ' 1 |'.repeat(40));
  ok(wide.head.length === CF.LIMITS.cols && wide.align.length === CF.LIMITS.cols && wide.rows[0].length === CF.LIMITS.cols && wide.moreCols === 10, 'table: columns capped', { head: wide.head.length, more: wide.moreCols });
}

// ---------- math ----------
{
  eq(inline('moment $M = \\frac{wL^2}{8}$ at midspan'), [T('moment '), M('M = \\frac{wL^2}{8}'), T(' at midspan')], 'math: $…$ inline');
  eq(inline('stress \\( \\sigma = M/S \\) here'), [T('stress '), M('\\sigma = M/S'), T(' here')], 'math: \\(…\\) inline');
  eq(inline('so $$x=1$$ here'), [T('so '), M('x=1', true), T(' here')], 'math: $$…$$ inside a line is display');
  eq(inline('and \\[ a+b \\] here'), [T('and '), M('a+b', true), T(' here')], 'math: \\[…\\] inside a line is display');
  eq(parse('Hand check:\n$$\\delta = \\frac{5wL^4}{384EI}$$\nOK.'), [P(T('Hand check:')), { type: 'displaymath', tex: '\\delta = \\frac{5wL^4}{384EI}' }, P(T('OK.'))], 'math: $$…$$ block between paragraphs');
  eq(parse('$$\nM = \\frac{wL^2}{8}\n  = 90\n$$'), [{ type: 'displaymath', tex: 'M = \\frac{wL^2}{8}\n  = 90' }], 'math: $$ block over several lines');
  eq(parse('$$M = 1\n+ 2$$'), [{ type: 'displaymath', tex: 'M = 1\n+ 2' }], 'math: $$ opening and closing on text lines');
  eq(parse('\\[ x^2 \\]'), [{ type: 'displaymath', tex: 'x^2' }], 'math: \\[…\\] block on one line');
  eq(parse('\\[\na + b\n\\]'), [{ type: 'displaymath', tex: 'a + b' }], 'math: \\[…\\] block over lines');
  eq(parse('\\begin{align*}\na &= 1 \\\\\nb &= 2\n\\end{align*}'), [{ type: 'displaymath', tex: '\\begin{align*}\na &= 1 \\\\\nb &= 2\n\\end{align*}' }], 'math: bare align* environment is display math');
  eq(inline('It costs $5 and $10.'), [T('It costs $5 and $10.')], 'math: "$5 and $10" stays text');
  eq(inline('from $5 to $ 10'), [T('from $5 to $ 10')], 'math: space after $ is not math');
  eq(inline('$x$5'), [T('$x$5')], 'math: closing $ followed by a digit is not math');
  eq(inline('$ x$'), [T('$ x$')], 'math: space after the opening $');
  eq(inline('$x $'), [T('$x $')], 'math: space before the closing $');
  eq(inline('save \\$5, then $x$'), [T('save $5, then '), M('x')], 'math: \\$ is a literal dollar');
  eq(inline('\\$x\\$'), [T('$x$')], 'math: escaped dollars on both sides stay text');
  eq(inline('a $5 fee, and $k$'), [T('a $5 fee, and '), M('k')], 'math: price, then a formula');
  eq(inline('use `$x$` here'), [T('use '), { type: 'code', text: '$x$' }, T(' here')], 'math: inside inline code stays code');
  eq(inline('`\\(a\\)` and ``$$b$$``'), [{ type: 'code', text: '\\(a\\)' }, T(' and '), { type: 'code', text: '$$b$$' }], 'math: \\( and $$ inside code stay code');
  eq(parse('```\n$$x$$\n$y$\n```'), [{ type: 'codeblock', lang: '', text: '$$x$$\n$y$' }], 'math: inside a fenced block stays code');
  eq(inline('$a*b*c$ and $x_1 + y_2$'), [M('a*b*c'), T(' and '), M('x_1 + y_2')], 'math: * and _ inside math are not emphasis');
  eq(kinds('$$\nM = 9'), ['paragraph'], 'math: unclosed $$ block stays text');
  ok(!allInline(parse('$$\nM = 9')).some(t => t.type === 'math'), 'math: unclosed $$ has no formula');
  ok(!allInline(parse('\\( a + b')).some(t => t.type === 'math'), 'math: unclosed \\( has no formula');
  eq(parse('$$x$$ is a formula'), [P(M('x', true), T(' is a formula'))], 'math: $$…$$ followed by text is inline display');
  eq(inline('**M = $90$ kN·m**'), [{ type: 'strong', children: [T('M = '), M('90'), T(' kN·m')] }], 'math inside bold');
}

// ---------- lists, headings, code, quotes, paragraphs ----------
{
  eq(parse('- one\n- two **b**\n* three'), [{ type: 'list', ordered: false, items: [
    { type: 'item', children: [T('one')] }, { type: 'item', children: [T('two '), { type: 'strong', children: [T('b')] }] }, { type: 'item', children: [T('three')] }] }], 'bullet list');
  eq(parse('1. one\n2) two'), [{ type: 'list', ordered: true, start: 1, items: [{ type: 'item', children: [T('one')] }, { type: 'item', children: [T('two')] }] }], 'numbered list');
  eq(parse('3. three\n4. four')[0].start, 3, 'numbered list keeps its first number');
  const nested = parse('1. Load\n   - dead\n   - live\n2. Check');
  ok(nested.length === 1 && nested[0].items.length === 2 && nested[0].items[0].lists && nested[0].items[0].lists[0].items.length === 2 && !nested[0].items[0].lists[0].ordered, 'nested bullet list inside a numbered item', nested);
  eq(kinds('1. a\n\n2. b'), ['list'], 'a blank line between items keeps one list');
  eq(parse('1. a\n\n2. b')[0].items.length, 2, 'loose list: two items');
  eq(kinds('- a\n1. b'), ['list', 'list'], 'a list of the other kind starts a new list');
  eq(kinds('- a\nSome text'), ['list', 'paragraph'], 'an unindented line ends the list');
  eq(parse('- a\n  continued')[0].items[0].children, [T('a'), { type: 'br' }, T('continued')], 'indented line continues the item');
  eq(kinds('Steps:\n1. a\n2. b'), ['paragraph', 'list'], 'a list right after a paragraph line');
  eq(kinds('2 * 3 * 4 = 24'), ['paragraph'], 'stars with spaces in text are not a list');
  eq(kinds('3.5 kN is the load'), ['paragraph'], 'a decimal number is not a list');
  eq(kinds('---\n***\n_ _ _'), ['hr', 'hr', 'hr'], 'rules');
  eq(parse('# One\n## Two\n### Three ###\n#### Four\n#hashtag'), [
    { type: 'heading', level: 1, children: [T('One')] }, { type: 'heading', level: 2, children: [T('Two')] },
    { type: 'heading', level: 3, children: [T('Three')] }, { type: 'heading', level: 3, children: [T('Four')] }, P(T('#hashtag'))], 'headings #, ##, ### (deeper ones shown as ###)');
  eq(parse('```python\nx = 1\n  y = **2**\n```\nafter'), [{ type: 'codeblock', lang: 'python', text: 'x = 1\n  y = **2**' }, P(T('after'))], 'fenced code with a language');
  eq(parse('~~~\na\n```\nb\n~~~'), [{ type: 'codeblock', lang: '', text: 'a\n```\nb' }], 'a fence closes only with the same mark');
  eq(parse('```\nnever closed\n$x$'), [{ type: 'codeblock', lang: '', text: 'never closed\n$x$' }], 'unclosed fence runs to the end');
  eq(parse('```a``` b'), [P({ type: 'code', text: 'a' }, T(' b'))], 'triple backticks on one line are inline code');
  eq(parse('> quoted *text*\n> more'), [{ type: 'blockquote', children: [P(T('quoted '), { type: 'em', children: [T('text')] }, { type: 'br' }, T('more'))] }], 'blockquote');
  eq(parse('line one\nline two'), [P(T('line one'), { type: 'br' }, T('line two'))], 'lines in a paragraph keep their breaks');
  eq(parse('para one\n\npara two').length, 2, 'a blank line separates paragraphs');
  eq(inline('an *assumed* value, _also_ this'), [T('an '), { type: 'em', children: [T('assumed')] }, T(' value, '), { type: 'em', children: [T('also')] }, T(' this')], 'italic with * and _');
  eq(inline('call max_displacement_value now'), [T('call max_displacement_value now')], 'snake_case is not emphasis');
  eq(inline('2 * 3 * 4'), [T('2 * 3 * 4')], 'spaced stars are not emphasis');
  eq(inline('\\*not italic\\*'), [T('*not italic*')], 'escaped stars');
  eq(inline('**bold** and ~~old~~'), [{ type: 'strong', children: [T('bold')] }, T(' and '), { type: 'del', children: [T('old')] }], 'bold and strike');
  eq(inline('*a **b** c*'), [{ type: 'em', children: [T('a '), { type: 'strong', children: [T('b')] }, T(' c')] }], 'nested emphasis');
  eq(inline('**unclosed'), [T('**unclosed')], 'unclosed bold stays text');
  eq(inline('a ` b'), [T('a ` b')], 'a lone backtick stays text');
}

// ---------- model text stays text ----------
{
  const src = [
    '<script>window.__pwned=1</script> <img src=x onerror="window.__pwned=1">',
    '[click](javascript:alert(1)) <a href="javascript:alert(1)">x</a> https://example.com/x?a=1',
    '| <b>cell</b> | <img src=x onerror=alert(2)> |', '|---|---|', '| <script>x()</script> | **<i>y</i>** |',
    '$\\href{javascript:alert(1)}{x}$ and $<img src=x>$',
    '<iframe src="https://example.com"></iframe> <svg onload="window.__pwned=1"></svg>',
  ].join('\n');
  const blocks = parse(src), spans = allInline(blocks);
  eq(blocks.map(b => b.type), ['paragraph', 'table', 'paragraph'], 'injection: HTML lines are paragraphs and a table');
  ok(spans.every(t => ['text', 'strong', 'em', 'del', 'code', 'math', 'br'].includes(t.type)), 'injection: only known inline kinds');
  const all = spans.map(t => t.text || t.tex || '').join('\n');
  for (const bit of ['<script>window.__pwned=1</script>', '<img src=x onerror="window.__pwned=1">', '[click](javascript:alert(1))', '<a href="javascript:alert(1)">x</a>', 'https://example.com/x?a=1',
    '<b>cell</b>', '<img src=x onerror=alert(2)>', '<script>x()</script>', '<i>y</i>', '<iframe src="https://example.com"></iframe>', '<svg onload="window.__pwned=1"></svg>'])
    ok(all.includes(bit), 'injection: kept as text: ' + bit);
  ok(spans.some(t => t.type === 'math' && t.tex === '\\href{javascript:alert(1)}{x}'), 'injection: \\href stays TeX data (KaTeX gets trust: false)');
  for (const t of spans) ok(Object.keys(t).every(k => ['type', 'text', 'tex', 'display', 'children'].includes(k)), 'tokens carry only kind and text', t);
  eq(inline('a \uE0000\uE001 $x$'), [T('a \uE0000\uE001 '), M('x')], 'private-use placeholder characters in the text stay as written');
  eq(inline('\uE0000\uE001'), [T('\uE0000\uE001')], 'a fake placeholder pulls in no token');
}

// ---------- never throws, stays fast ----------
{
  const odd = [undefined, null, 42, {}, [], '', '\n\n', '$$', '$$\n', '\\[', '\\(', '```', '~~~\n', '|', '||', '|-|', '| a |\n|-|', '> > > >', '#', '-', '1.', '* * *x', '**', '__', '`', '``', '$', '\\', '\uE000', '\uE001\uE000',
    '$$\n'.repeat(500), '\\[\n'.repeat(500), '- '.repeat(1000), '  - a\n'.repeat(300), ' '.repeat(5000) + '- x', '>'.repeat(5000) + ' deep', '1. a\n'.repeat(10) + '      - b\n'.repeat(10),
    { toString() { throw new Error('nope'); } }];
  let threw = null;
  for (const v of odd) { try { const r = parse(v); if (!Array.isArray(r)) throw new Error('not an array'); } catch (e) { threw = [v, String(e)]; break; } }
  ok(!threw, 'parse never throws on odd input', threw);
  const t0 = Date.now();
  const heavy = {
    pipes: '|'.repeat(200000),
    pipeRows: '| a | b |\n|---|---|\n' + '| 1 | 2 |\n'.repeat(20000),
    pipeLines: '| | | | |\n'.repeat(20000),
    dollars: '$a '.repeat(70000),
    displays: '$$a\n'.repeat(50000),
    brackets: '\\[\n'.repeat(60000) + '```\n',
    stars: '*a '.repeat(70000), unders: '_a '.repeat(70000), bolds: '**a '.repeat(50000), strikes: '~~a '.repeat(50000),
    ticks: '`a '.repeat(70000), doubleTicks: '``a '.repeat(50000), parens: '\\(a '.repeat(50000), mixed: '*_~`$\\'.repeat(35000),
    fences: '```\n'.repeat(50000), quotes: '> a\n'.repeat(50000), lists: '- a\n  - b\n'.repeat(20000), headings: '# a\n'.repeat(50000),
    longLine: 'x'.repeat(200000), heads: '#'.repeat(3) + ' ' + ' '.repeat(200000) + 'x',
  };
  const slow = [];
  for (const [name, s] of Object.entries(heavy)) { const a = Date.now(); try { parse(s); } catch (e) { slow.push(name + ' threw ' + e); } const ms = Date.now() - a; if (ms > 400) slow.push(name + ' ' + ms + ' ms'); }
  ok(!slow.length, 'parse stays fast on 200 KB of hostile input', slow);
  ok(Date.now() - t0 < 4000, 'all heavy cases in under 4 s', Date.now() - t0);
  const capped = parse('a'.repeat(CF.LIMITS.chars + 10));
  ok(capped[capped.length - 1].type === 'note' && /10 more characters/.test(capped[capped.length - 1].text), 'very long replies are cut with a note', capped[capped.length - 1]);
  eq(parse('$' + 'x'.repeat(5000) + '$')[0].children[0].tex.length, 5000, 'a long formula stays one token (render shows it as source)');
}

// ---------- KaTeX settings ----------
{
  ok(CF.KATEX.version === '0.16.47' && CF.KATEX.js === 'https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/katex.min.js' && CF.KATEX.css === 'https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/katex.min.css', 'KaTeX: pinned version and URLs');
  let dir = null;
  for (const c of [() => path.dirname(require.resolve('katex/package.json')), () => '/opt/npm-tools/node_modules/katex']) { try { const d = c(); if (fs.existsSync(path.join(d, 'dist/katex.min.js'))) { dir = d; break; } } catch (e) { /* next */ } }
  if (dir && JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version === CF.KATEX.version) {
    const sri = f => 'sha384-' + require('crypto').createHash('sha384').update(fs.readFileSync(path.join(dir, 'dist', f))).digest('base64');
    ok(sri('katex.min.js') === CF.KATEX.jsIntegrity, 'KaTeX: script SRI matches the npm file', sri('katex.min.js'));
    ok(sri('katex.min.css') === CF.KATEX.cssIntegrity, 'KaTeX: stylesheet SRI matches the npm file', sri('katex.min.css'));
  } else console.log('SKIP KaTeX SRI check (katex@' + CF.KATEX.version + ' is not installed here)');
  let rejected = false;
  CF.loadKatex().then(() => {}, () => { rejected = true; });
  setImmediate(() => ok(rejected, 'KaTeX: loadKatex() rejects (not throws) in Node'));
  ok(CF.setKatex(null) === false && CF.setKatex({}) === false, 'setKatex refuses objects without render()');
  ok(CF.render('x', null) === null && CF.render('x', {}) !== undefined, 'render() without a DOM element does not throw');
}

// ---------- the source has no way to build HTML from strings ----------
{
  const code = fs.readFileSync(path.join(__dirname, '../src/72-chat-format.js'), 'utf8');
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval', 'new Function', 'Function(', 'setTimeout', 'setInterval', 'DOMParser', 'createContextualFragment', 'renderToString', 'srcdoc', 'javascript:', 'createElement(\'a\')', 'createElement("a")', 'innerText', 'cssText'])
    ok(!code.includes(bad), 'source does not contain ' + bad);
  const urls = [...code.matchAll(/\.(href|src)\s*=\s*([^;]+);/g)].map(m => m[1] + '=' + m[2].trim());
  ok(urls.length === 2 && urls.includes('href=KATEX.css') && urls.includes('src=KATEX.js'), 'the only URLs set are the pinned KaTeX files', urls);
  ok(!/\.style\.(?!textAlign\b)/.test(code) && !/setAttribute\(\s*['"]style/.test(code), 'source sets no style but text-align');
  const attrs = [...code.matchAll(/setAttribute\(\s*([^,]+),/g)].map(m => m[1].trim());
  ok(attrs.every(a => a === "'scope'"), 'setAttribute only with fixed names', attrs);
  ok((code.match(/\.render\(/g) || []).length === 1 && /k\.render\([^;]*, shape, KATEX_OPTIONS\(m\.display\)\)/.test(code), 'KaTeX is called in one place, with render()');
  ok(/displayMode: display, throwOnError: false, trust: false, strict: 'ignore', maxSize: 20, maxExpand: 200/.test(code), 'KaTeX options: trust off, sizes and expansion capped');
  ok(/link\.href = KATEX\.css/.test(code) && /link\.integrity = KATEX\.cssIntegrity/.test(code) && /script\.integrity = KATEX\.jsIntegrity/.test(code) && (code.match(/crossOrigin = 'anonymous'/g) || []).length === 2, 'KaTeX is loaded with SRI and crossOrigin anonymous');
  ok(code.trimEnd().endsWith("if (typeof module !== 'undefined') module.exports = ChatFormat;") && /^const ChatFormat = \(\(\) => \{/m.test(code), 'module shape: one global, exported for Node');
}

setImmediate(() => setImmediate(() => {
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}));
