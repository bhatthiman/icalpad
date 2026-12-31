// Build: joins the source files in src/ into one self-contained index.html at the repository root,
// and writes dist/core.cjs (the math engine as a Node module) for the tests.
// Usage: node build.js
const fs = require('fs'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');

const parts = ['10-kernel.js', '20-algebra.js', '30-lang.js', '40-tex.js', '45-bridge.js'].map(rd);
const api = 'return { C, CalcError, Pending, evalDoc, parseStatement, parseExpr, runStatement, ev, tex, txt, disp, toTex, toText, texToHtml, mdToHtml, escH, latexToSrc, numericC, simplify, ratsimp, UNITS, FN, NF, BIND, symTex, fmtNum, key, size, subst, N, F, S, M, fn, addA, mulA, pow, rel, isNum, val, quant, symbolsOf, EMPTY_ENV, unitInfo, dimsOf, pickUnit, sameDims, PI, E, IM, INF, TRUE, FALSE, fromJ, unevaluated };';
const core = `const Core = (() => {\n'use strict';\n${parts.join('\n')}\n${api}\n})();\n`;

fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'core.cjs'), core + 'module.exports = Core;\n');

// The assistant: its core (also a Node module for the tests), its system prompt, and its panel.
const version = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;
const aiCore = rd('70-ai-core.js').replace('"__SYSTEM_MD__"', () => JSON.stringify(rd('ai/system-prompt.md')));
// The basic mode (Gemini Nano): the form and its checks, and the on-device model. Chat formatting draws replies.
const opt = f => fs.existsSync(path.join(__dirname, 'src', f)) ? rd(f) : '';
const basic = rd('73-basic.js').replace(/\nif \(typeof module !== 'undefined'\) module\.exports = Basic;\s*$/, '\n');
const chatFmt = opt('72-chat-format.js').replace(/\nif \(typeof module !== 'undefined'\)[^\n]*\s*$/, '\n');
fs.writeFileSync(path.join(__dirname, 'dist', 'ai.cjs'), `${core}\n${rd('50-data.js')}\n${aiCore}\n${basic}\n${rd('74-nano.js')}\nmodule.exports = { Core, AICore, HELP, EXAMPLES, fromScript, Basic, Nano };\n`);

const html = rd('shell.html')
  .replace('/*__CSS__*/', () => (rd('style.css') + opt('chat-format.css')).replace('__SYMFONT__', () => fs.readFileSync(path.join(__dirname, 'src', 'fonts', 'icalpad-symbols.woff2')).toString('base64')).replace('__SYMRANGE__', () => rd('fonts/icalpad-symbols.unicodes.txt').trim()))
  .replace('/*__CORE__*/', () => core)
  .replace('/*__DATA__*/', () => rd('50-data.js'))
  .replace('/*__APP__*/', () => rd('60-app.js').replace('"__BRIDGE__"', () => JSON.stringify(rd('bridge.py'))).replace("'__VERSION__'", () => JSON.stringify(version)))
  .replace('/*__AI__*/', () => [aiCore, chatFmt, basic, rd('74-nano.js'), rd('75-ai-ui.js')].join('\n'));
fs.writeFileSync(path.join(__dirname, 'index.html'), html);

console.log(`index.html  ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB`);
console.log(`dist/core.cjs  ${(Buffer.byteLength(core) / 1024).toFixed(1)} KB`);
console.log(`version ${version}`);
