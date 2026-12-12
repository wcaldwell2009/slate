#!/usr/bin/env node
// Builds the side-by-side sheet for the Aurora colour schemes: one row per
// scheme (with its background, text and button colours), one column per screen.
//
//   node schemes-overview.mjs  -> writes _overview/2-aurora-colour-schemes.html
//                                 and prints the window size to shoot it at
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMES } from './recolor.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FOLDER = 'Aurora colour schemes';
const top = path.join(here, '..', FOLDER);
const SCREENS = ['1 Documents', '2 Writing', '3 Slideshow', '4 Copilot'];
const LABELS = ['Documents (home)', 'Writing a paper', 'Making a slideshow', 'Copilot'];

// the value a scheme's stylesheet ends up with (the last declaration wins)
function finalVar(css, name) {
  const all = [...css.matchAll(new RegExp('--' + name + ':\\s*([^;]+);', 'g'))];
  return all.length ? all[all.length - 1][1].trim() : '';
}

const rows = SCHEMES.map((s, i) => {
  const dir = `${i + 1} ${s.name}`;
  const css = fs.readFileSync(path.join(here, 'aurora-' + s.slug, 'style.css'), 'utf8');
  const bg = finalVar(css, 'bg-0'), ink = finalVar(css, 'ink'), grad = finalVar(css, 'grad');
  const label = s.onGrad || '#fff';
  const cells = SCREENS.map((sc) => {
    const file = path.join(top, dir, sc + '.png');
    return fs.existsSync(file)
      ? `<img src="${encodeURI('../../' + FOLDER + '/' + dir + '/' + sc + '.png')}" alt="">`
      : '<div class="missing">not made</div>';
  }).join('');
  const chips = `<span class="chip" style="background:${bg};color:${ink}">Aa</span>`
    + `<span class="btn" style="background:${grad};color:${label}">New document</span>`;
  return `<section><header><b>${i + 1}</b><h2>${s.name}</h2><p>${s.blurb || ''}</p><div class="chips">${chips}</div></header><div class="shots">${cells}</div></section>`;
}).join('\n');

const THUMB_W = 330, THUMB_H = Math.round(THUMB_W * 820 / 1440), GAP = 12, PAD = 28;
const W = PAD * 2 + THUMB_W * 4 + GAP * 3;
const ROW = 58 + THUMB_H + 26;
const H = 96 + SCHEMES.length * ROW + 18;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Aurora colour schemes</title><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{background:#ECEAF1;color:#1D1B26;font:14px/1.35 -apple-system,"Helvetica Neue",Arial,sans-serif;padding:${PAD}px ${PAD}px 0}
h1{font-size:26px;font-weight:700;letter-spacing:-.01em}
.sub{margin-top:4px;color:#5D596B;font-size:14px}
.cols{display:grid;grid-template-columns:repeat(4,${THUMB_W}px);gap:${GAP}px;margin-top:16px;color:#5D596B;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em}
section{height:${ROW}px;padding-top:12px}
header{display:flex;align-items:center;gap:10px;height:46px}
header b{display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:#1D1B26;color:#fff;font-size:13px}
header h2{font-size:19px;font-weight:700}
header p{color:#5D596B;font-size:14px}
.chips{margin-left:auto;display:flex;gap:8px;align-items:center}
.chip{display:grid;place-items:center;width:34px;height:26px;border-radius:8px;font-weight:700;font-size:13px;box-shadow:0 0 0 1px rgba(0,0,0,.12)}
.btn{display:inline-flex;align-items:center;height:26px;padding:0 14px;border-radius:9px;font-weight:600;font-size:12.5px}
.shots{display:grid;grid-template-columns:repeat(4,${THUMB_W}px);gap:${GAP}px}
.shots img,.missing{width:${THUMB_W}px;height:${THUMB_H}px;border-radius:8px;display:block;box-shadow:0 0 0 1px rgba(0,0,0,.14),0 6px 16px -8px rgba(0,0,0,.35)}
.missing{display:grid;place-items:center;background:#ddd;color:#888}
</style></head><body>
<h1>Aurora — colour schemes</h1>
<p class="sub">Same layout, type and screens; only the colours change. Each one's own folder has the four screens full size.</p>
<div class="cols">${LABELS.map((l) => `<span>${l}</span>`).join('')}</div>
${rows}
</body></html>`;
const outDir = path.join(here, '_overview');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, '2-aurora-colour-schemes.html'), html);
console.log(`SHOT_W=${W} SHOT_H=${H}`);
