#!/usr/bin/env node
// Builds the "all six side by side" comparison sheet from whatever option
// screenshots exist: one row per option, one column per screen.
//
//   node overview.mjs        -> writes _overview/1-all-six-side-by-side.html
//                               and prints the window size to shoot it at
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const top = path.join(here, '..');
const BLURB = {
  Paper: 'Light and calm, like a printed page. Serif type, thin rules, menu across the top.',
  Glass: 'Apple-style frosted glass floating over a soft colour wash. Dock at the bottom.',
  Command: 'Black, dense and fast, built around the keyboard. Tabs and a command bar on top.',
  Bento: 'Bright and friendly. Every tool has its own colour; rounded tiles fit together.',
  Poster: 'Loud and bold. Cream paper, thick black outlines, flat colours, folder tabs.',
  Aurora: 'Dark with a soft glow, built around Claude: chat on the left, your work on the right.',
};
const SCREENS = ['1 Documents', '2 Writing', '3 Slideshow', '4 Copilot'];
const LABELS = ['Documents (home)', 'Writing a paper', 'Making a slideshow', 'Copilot'];
const options = fs.readdirSync(top).filter((d) => /^Option \d+ - /.test(d)).sort((a, b) => parseInt(a.slice(7)) - parseInt(b.slice(7)));
const rows = options.map((dir) => {
  const m = dir.match(/^Option (\d+) - (.+)$/);
  const cells = SCREENS.map((s) => {
    const file = path.join(top, dir, s + '.png');
    return fs.existsSync(file)
      ? `<img src="${encodeURI('../../' + dir + '/' + s + '.png')}" alt="">`
      : '<div class="missing">not made</div>';
  }).join('');
  return `<section><header><b>${m[1]}</b><h2>${m[2]}</h2><p>${BLURB[m[2]] || ''}</p></header><div class="shots">${cells}</div></section>`;
}).join('\n');

const THUMB_W = 330, THUMB_H = Math.round(THUMB_W * 820 / 1440), GAP = 12, PAD = 28;
const W = PAD * 2 + THUMB_W * 4 + GAP * 3;
const ROW = 58 + THUMB_H + 26;
const H = 96 + options.length * ROW + 18;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Slate redesign options</title><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#fff;color:#16171d;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
body{padding:0 ${PAD}px}
.top{height:96px;display:flex;flex-direction:column;justify-content:center;gap:5px}
.top h1{font-size:24px;letter-spacing:-.02em}
.top p{font-size:13px;color:#5d6070}
section{height:${ROW}px}
section header{height:58px;display:flex;align-items:center;gap:12px;border-top:1px solid #e4e5ea}
section header b{flex:none;width:30px;height:30px;border-radius:50%;background:#16171d;color:#fff;font-size:15px;display:grid;place-items:center}
section header h2{font-size:19px;letter-spacing:-.01em;flex:none}
section header p{font-size:13.5px;color:#4d5060}
.shots{display:grid;grid-template-columns:repeat(4,${THUMB_W}px);gap:${GAP}px}
.shots img,.missing{width:${THUMB_W}px;height:${THUMB_H}px;display:block;border-radius:6px;outline:1px solid rgba(0,0,0,.14);outline-offset:-1px}
.missing{display:grid;place-items:center;color:#999;font-size:12px;background:#f3f3f5}
</style></head><body>
<div class="top"><h1>Slate redesign — ${options.length} options, side by side</h1><p>Each row is one design. Left to right: ${LABELS.join(' · ')}. The full-size pictures are in each option's folder.</p></div>
${rows}
</body></html>`;
fs.mkdirSync(path.join(here, '_overview'), { recursive: true });
fs.writeFileSync(path.join(here, '_overview', '1-all-six-side-by-side.html'), html);
console.log(`SHOT_W=${W} SHOT_H=${H}`);
