#!/usr/bin/env node
// Makes colour-scheme variants of the Aurora mockup.
//
//   node recolor.mjs            -> writes _mockup-source/aurora-<scheme>/ for every scheme
//
// Every colour in aurora/ (the stylesheet and the four pages) is sorted into a
// FAMILY — the night background, the text inks, or one of the accent hues the
// glow is built from — and each scheme says what that family becomes. The move
// is done in OKLCH, so a pale tint of violet becomes the same pale tint of the
// new hue, and a deep shade stays a deep shade. Layout, type and spacing are
// untouched: only colours change.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'aurora');

// ---- colour maths (sRGB <-> OKLab/OKLCH) ---------------------------------
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function rgbToLch([r, g, b]) {
  r = toLin(r / 255); g = toLin(g / 255); b = toLin(b / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
function labToLin(L, A, B) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}
function lchToRgb([L, C, H]) {
  L = Math.min(1, Math.max(0, L)); C = Math.max(0, C);
  const at = (c) => labToLin(L, c * Math.cos(H * Math.PI / 180), c * Math.sin(H * Math.PI / 180));
  const ok = (lin) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  let lin = at(C);
  if (!ok(lin)) { // out of gamut: keep lightness and hue, give up chroma
    let lo = 0, hi = C;
    for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (ok(at(mid))) lo = mid; else hi = mid; }
    lin = at(lo);
  }
  return lin.map((v) => Math.round(Math.min(1, Math.max(0, toGam(Math.min(1, Math.max(0, v))))) * 255));
}
const hexToRgb = (h) => { h = h.replace('#', ''); if (h.length <= 4) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? [parseInt(h.slice(6, 8), 16) / 255] : []); };
const lchOf = (hex) => rgbToLch(hexToRgb(hex).slice(0, 3));

// ---- the families, as they are in the original Aurora ---------------------
const ORIGINAL = {
  night: '#0B0A14', ink: '#F4F2FF',
  violet: '#8B5CF6', indigo: '#818CF8', fuchsia: '#D946EF', pink: '#EC4899', orange: '#FB923C', cyan: '#22D3EE',
};
const ACCENTS = ['violet', 'indigo', 'fuchsia', 'pink', 'orange', 'cyan'];

// Colours that are not Slate's to change: pure white and black (glass,
// shadows, the white page, the black slide text) and the third-party
// scholarship website drawn inside the copilot's live view.
const KEEP = new Set(['255,255,255', '0,0,0', '27,42,78', '200,146,43', '58,67,89', '185,192,207', '28,35,51']);

function familyOf([L, C, H]) {
  if (L < 0.33) return 'night';
  if (C < 0.04) return 'ink';
  let best = null, bestD = 1e9;
  for (const f of ACCENTS) {
    const h = lchOf(ORIGINAL[f])[2];
    const d = Math.min(Math.abs(H - h), 360 - Math.abs(H - h));
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

function makeMapper(scheme) {
  const cache = new Map();
  return function map(rgb) {
    const key = rgb.join(',');
    if (KEEP.has(key)) return rgb;
    if (cache.has(key)) return cache.get(key);
    const lch = rgbToLch(rgb);
    const fam = familyOf(lch);
    const from = lchOf(ORIGINAL[fam]);
    const to = lchOf(scheme.families[fam] || ORIGINAL[fam]);
    let L = lch[0] + (to[0] - from[0]);
    if (fam === 'night' || fam === 'ink') L = lch[0] + (to[0] - from[0]) * (fam === 'ink' ? 0.5 : 1);
    const C = from[1] > 1e-4 ? lch[1] * (to[1] / from[1]) : to[1];
    const H = fam === 'night' || fam === 'ink' ? to[2] : (lch[2] + (to[2] - from[2]) + 360) % 360;
    const out = lchToRgb([Math.min(0.985, L), Math.min(C, 0.32), H]);
    cache.set(key, out);
    return out;
  };
}

const COLOUR = /#[0-9A-Fa-f]{8}\b|#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/g;
const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();
function recolorText(text, map) {
  return text.replace(COLOUR, (m, r, g, b, a) => {
    if (m.startsWith('#')) {
      const parts = hexToRgb(m);
      const out = map(parts.slice(0, 3));
      const alpha = parts.length === 4 ? hex2(Math.round(parts[3] * 255)) : '';
      return '#' + out.map(hex2).join('') + alpha;
    }
    const out = map([+r, +g, +b]);
    return a !== undefined ? `rgba(${out.join(', ')}, ${a})` : `rgb(${out.join(', ')})`;
  });
}


// ---- light mode -----------------------------------------------------------------
// Flipping a dark design to light is not a hue swap: white glass becomes frosted
// white panels, white hairlines become dark ones, pale text tints become deep
// shades, and heavy black shadows become soft ones. So the stylesheet is read
// declaration by declaration and each colour is moved by what it is drawing.
const INK_LINE = [28, 22, 60];
const isWhite = (rgb) => rgb.join(',') === '255,255,255';
const isBlack = (rgb) => rgb.join(',') === '0,0,0';
const isSite = (rgb) => KEEP.has(rgb.join(',')) && !isWhite(rgb) && !isBlack(rgb);
function fmt(rgb, a, wasHex) {
  if (a === undefined || a >= 1) return wasHex ? '#' + rgb.map(hex2).join('') : `rgb(${rgb.join(', ')})`;
  return `rgba(${rgb.join(', ')}, ${+a.toFixed(3)})`;
}
function lightColour(kind, rgb, a) {
  if (isSite(rgb)) return null;
  const lch = rgbToLch(rgb);
  const fam = isWhite(rgb) ? 'white' : isBlack(rgb) ? 'black' : familyOf(lch);
  const [L, C, H] = lch;
  const alpha = a === undefined ? 1 : a;
  if (kind === 'text') {
    if (fam === 'ink') return [lchToRgb([Math.min(0.62, Math.max(0.14, 1.10 - L)), C * 0.9, H]), a];
    if (fam !== 'white' && fam !== 'black' && fam !== 'night' && L > 0.62) return [lchToRgb([1.22 - L, Math.min(0.2, C * 2.2), H]), a];
    return null;
  }
  if (kind === 'fill') {
    if (fam === 'white' && alpha < 1) return [rgb, Math.min(0.9, 0.38 + alpha * 4)];
    if (fam === 'night' && alpha < 1) return [[255, 255, 255], Math.min(0.92, alpha + 0.35)];
    if (fam === 'night') return [lchToRgb([1 - (L - 0.155) * 0.35, C * 0.5, H]), a];
    return null;
  }
  if (kind === 'line') {
    if (fam === 'white') return [INK_LINE, Math.min(0.2, (alpha < 1 ? alpha : 0.12) + 0.02)];
    if (fam === 'night') return [lchToRgb([0.9, C * 0.5, H]), a];
    return null;
  }
  return null;
}
function lightShadow(value) {
  // split on top-level commas
  const parts = []; let depth = 0, cur = '';
  for (const ch of value) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  return parts.map((part) => {
    const ring = /^\s*(inset\s+)?0\s+0\s+0\s+[\d.]+px/.test(part);
    const highlight = /inset\s+0\s+-?1px\s+0\b/.test(part);
    return part.replace(COLOUR, (m, r, g, b, a) => {
      const wasHex = m.startsWith('#');
      const parts2 = wasHex ? hexToRgb(m) : [+r, +g, +b, a === undefined ? undefined : +a];
      const rgb = parts2.slice(0, 3), al = parts2[3];
      if (isSite(rgb)) return m;
      const fam = isWhite(rgb) ? 'white' : isBlack(rgb) ? 'black' : familyOf(rgbToLch(rgb));
      const alpha = al === undefined ? 1 : al;
      if (highlight) return fam === 'white' ? m : fmt([40, 30, 90], alpha * 0.3);
      if (ring) {
        if (fam === 'white') return fmt(INK_LINE, 0.12);
        if (fam === 'night' && alpha >= 1) return '#FFFFFF';
        if (fam === 'night' || fam === 'black') return fmt(INK_LINE, Math.min(0.16, alpha * 0.4));
        return m;
      }
      if (fam === 'white') return m;
      if (fam === 'night' || fam === 'black') return fmt([40, 30, 90], Math.min(0.18, alpha * 0.25));
      return fmt(rgb, alpha * 0.55, false);
    });
  }).join(',');
}
function lightifyCss(css) {
  return css.replace(/([-\w]+)(\s*:\s*)([^;{}]+)(;)/g, (decl, prop, colon, value, semi) => {
    if (prop.startsWith('--')) return decl;
    let kind = null;
    if (/^(color|caret-color|text-decoration-color|-webkit-text-fill-color|fill|stroke)$/.test(prop)) kind = 'text';
    else if (/^background/.test(prop)) kind = 'fill';
    else if (/^(border|outline)/.test(prop)) kind = 'line';
    else if (/^(box-shadow|text-shadow|filter)$/.test(prop)) return prop + colon + lightShadow(value) + semi;
    if (!kind) return decl;
    const v = value.replace(COLOUR, (m, r, g, b, a) => {
      const wasHex = m.startsWith('#');
      const parts = wasHex ? hexToRgb(m) : [+r, +g, +b, a === undefined ? undefined : +a];
      const out = lightColour(kind, parts.slice(0, 3), parts[3]);
      return out ? fmt(out[0], out[1], wasHex && (out[1] === undefined || out[1] >= 1)) : m;
    });
    return prop + colon + v + semi;
  });
}


// ---- text on the accent gradient --------------------------------------------
// Buttons carry a label on the accent gradient. The original's middle is about
// 3.5:1 against white; a scheme whose accents are lighter than that gets its
// gradient deepened (same hues, less light) so white still reads. A scheme
// whose accents are meant to stay pale (silver, gold) sets onGrad and gets dark
// labels instead.
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => toLin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export function deepen(hex, min) {
  const [L, C, H] = lchOf(hex);
  for (let d = 0; d <= 0.6; d += 0.004) {
    const rgb = lchToRgb([L - d, C, H]);
    if (contrast(rgb, [255, 255, 255]) >= min) return '#' + rgb.map(hex2).join('');
  }
  return hex;
}
const ON_GRAD = `.btn-grad, .orb, .send,
.page-documents .rail-item[data-tool="documents"] .rail-ico,
.page-slideshows .rail-item[data-tool="slideshows"] .rail-ico,
.page-copilot .rail-item[data-tool="copilot"] .rail-ico`;
function gradCss(scheme) {
  if (scheme.slug === 'original' || scheme.mode === 'light') return '';
  if (scheme.onGrad) return `\n${ON_GRAD} { color: ${scheme.onGrad}; text-shadow: none; }\n.brand-mark path { stroke: ${scheme.onGrad}; }\n`;
  const f = { ...ORIGINAL, ...scheme.families };
  const g = [deepen(f.violet, 3.5), deepen(f.fuchsia, 3.5), deepen(f.pink, 3.5), deepen(f.orange, 2.6)];
  return `\n:root { --grad: linear-gradient(100deg, ${g[0]} 0%, ${g[1]} 38%, ${g[2]} 62%, ${g[3]} 112%); }\n`;
}

// ---- the schemes ------------------------------------------------------------
export const SCHEMES = [
  { slug: 'original', name: 'Original', blurb: 'The one you picked: violet, pink and orange light on a near-black night.', families: {} },
  {
    slug: 'glacier', name: 'Glacier', blurb: 'Cool and calm: deep navy with blue and ice-cyan light.',
    families: {
      night: '#060A14', ink: '#EEF4FF',
      violet: '#5B7CFA', indigo: '#93A5FF', fuchsia: '#3BA7F5', pink: '#38D2F0', orange: '#A7F0FF', cyan: '#B49CFF',
    },
  },
  {
    slug: 'borealis', name: 'Borealis', blurb: 'The real northern lights: green and teal glow with a little violet.',
    families: {
      night: '#040C10', ink: '#EEF8F4',
      violet: '#10B981', indigo: '#5EEAD4', fuchsia: '#14B8A6', pink: '#06B6D4', orange: '#A78BFA', cyan: '#A78BFA',
    },
  },
  {
    slug: 'ember', name: 'Ember', blurb: 'Warm: a dark brown night lit orange and gold, like a fire.',
    families: {
      night: '#120C09', ink: '#FFF6EC',
      violet: '#E4572E', indigo: '#FF8A8A', fuchsia: '#F27A1A', pink: '#F7A21B', orange: '#FFD66B', cyan: '#8EC5FF',
    },
    onGrad: '#1F0D03',
  },
  {
    slug: 'moonlight', name: 'Moonlight', blurb: 'No colour at all: black, white and silver. The quietest one.',
    families: {
      night: '#0A0A0C', ink: '#F5F5F7',
      violet: '#8E8E9A', indigo: '#A9B4D0', fuchsia: '#BDBDC8', pink: '#E2E2EA', orange: '#FFFFFF', cyan: '#9CC8FF',
    },
    onGrad: '#121216',
  },
  {
    slug: 'daylight', name: 'Daylight', blurb: 'The same design flipped to light, keeping the original glow colours.', mode: 'light', families: {},
    extraCss: `
:root {
  --bg-0: #F7F4FB; --bg-1: #EFEAF7; --well: #FFFFFF;
  --ink: #1C1830; --ink-2: #4E4867; --ink-3: #6B6585;
  --surf: rgba(255, 255, 255, .55); --surf-2: rgba(255, 255, 255, .68); --surf-3: rgba(255, 255, 255, .82);
  --line: rgba(28, 22, 60, .09); --line-2: rgba(28, 22, 60, .16);
  --lilac: #7653E0;
  --grad-soft: linear-gradient(100deg, #7C3AED 0%, #DB2777 55%, #EA580C 100%);
}
body::before { opacity: .035; mix-blend-mode: multiply; }
.page-documents .rail-item[data-tool="documents"],
.page-slideshows .rail-item[data-tool="slideshows"],
.page-copilot .rail-item[data-tool="copilot"] { color: var(--ink); }
.page-documents .rail-item[data-tool="documents"] .rail-ico,
.page-slideshows .rail-item[data-tool="slideshows"] .rail-ico,
.page-copilot .rail-item[data-tool="copilot"] .rail-ico { color: #fff; }
.tb.on, .strip-item.sel .strip-n, .chat-tab.on, .seg-item.on { color: var(--ink); }
.lights i { background: rgba(28, 22, 60, .18); }
`,
  },
];

function build(scheme) {
  const dest = path.join(here, 'aurora-' + scheme.slug);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const map = makeMapper(scheme);
  for (const f of fs.readdirSync(SRC)) {
    if (!/\.(css|html)$/.test(f)) continue;
    let text = fs.readFileSync(path.join(SRC, f), 'utf8');
    if (scheme.mode === 'light') { if (f.endsWith('.css')) text = lightifyCss(text); }
    else if (scheme.slug !== 'original') text = recolorText(text, map);
    if (f.endsWith('.html') && scheme.slug !== 'original' && scheme.mode !== 'light' && !scheme.onGrad) {
      text = text.replace(/stop-color="(#[0-9A-Fa-f]{6})"/g, (m, hex) => `stop-color="${deepen(hex, 3.2)}"`);
    }
    if (f === 'style.css') {
      const extra = gradCss(scheme) + (scheme.extraCss || '');
      if (extra.trim()) text += '\n/* ---- scheme adjustments ---- */' + extra;
    }
    fs.writeFileSync(path.join(dest, f), text);
  }
  return dest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv[2];
  for (const s of SCHEMES) if (!only || only === s.slug) console.log('built', path.relative(here, build(s)));
}
