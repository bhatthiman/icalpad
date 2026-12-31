// Draws the handwritten test pictures: an SVG source each (Caveat, a handwriting font under the SIL Open Font
// License, see images/OFL-Caveat.txt), rendered to PNG in Chrome. Run: node tools/on-device-eval/make-images.js
const fs = require('fs'), path = require('path');
let chromium; for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { ({ chromium } = require(m)); break; } catch (e) { /* next */ } }
const DIR = path.join(__dirname, 'images');
const PAGES = {
  beam: ['Beam, simply supported', 'w = 15 kN/m', 'L = 5 m', 'M = w L² / 8 = ?'],
  proj: ['Projectile', 'v₀ = 20 m/s', 'θ = 35°', 'g = 9.81 m/s²', 'R = v₀² sin(2θ) / g'],
  circle: ['Pipe section', 'd = 120 mm', 'A = π d² / 4 = ?'],
  ohm: ['Resistor', 'V = 12 V', 'R = 4 Ω', 'I = V / R', 'P = V · I'],
  column: ['Euler buckling', 'E = 200 GPa', 'I = 8.0 × 10⁶ mm⁴', 'L = 3 m,  K = 1', 'Pcr = π² E I / (K L)²'],
  ke: ['Car', 'm = 1200 kg', 'v = 25 m/s', 'KE = ½ m v² = ?'],
};
const W = 760, LH = 62;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function svg(lines) {
  const h = 60 + LH * lines.length;
  const rules = Array.from({ length: lines.length + 1 }, (_, i) => `<line x1="0" x2="${W}" y1="${44 + LH * i + 14}" y2="${44 + LH * i + 14}" stroke="#b9cde6" stroke-width="1.2"/>`).join('');
  const text = lines.map((t, i) => `<text x="${48 + (i % 2) * 6}" y="${44 + LH * i + 4}" transform="rotate(${[-1.2, 0.8, -0.5, 1.1, -0.8][i % 5]} 60 ${44 + LH * i})" font-family="Caveat" font-size="${i === 0 ? 40 : 44}" fill="#1f2a5c">${esc(t)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}">
<style>@font-face { font-family: Caveat; src: url(caveat-latin-400-normal.woff2) format("woff2"); }</style>
<rect width="${W}" height="${h}" fill="#fdfcf6"/><line x1="34" x2="34" y1="0" y2="${h}" stroke="#e3a3a3" stroke-width="1.5"/>${rules}${text}</svg>\n`;
}
(async () => {
  const b = await chromium.launch({ executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined, args: ['--no-sandbox'] });
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, lines] of Object.entries(PAGES)) {
    const s = svg(lines); fs.writeFileSync(path.join(DIR, name + '.svg'), s);
    await p.goto('file://' + path.join(DIR, name + '.svg')); await p.waitForTimeout(300);
    const el = await p.$('svg'); await el.screenshot({ path: path.join(DIR, name + '.png') });
  }
  await b.close();
  console.log(Object.keys(PAGES).map(n => n + '.png').join(' '));
})();
