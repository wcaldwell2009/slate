'use strict';
// `npm run themes` — turns tools/themes/schemes.js into the colour tokens the
// stylesheets use. Writes:
//   public/themes.css                 one block per scheme x mode
//   public/themes.json                the Settings page's preview swatches
//   browser-copilot/public/themes.css the same file, so the copilot matches
//
// The stylesheets never name a colour themselves: every colour on screen is a
// var(--token) from here. That is what makes a scheme switch one attribute on
// <html> instead of a second stylesheet.
//
// Every pairing that carries text is CHECKED here, not trusted. A colour that
// is too faint against the glass it sits on is moved in lightness (same hue,
// OKLCH) until it passes, so a palette can be copied faithfully from its
// source and still be readable. The smoke suite re-runs these checks.

const fs = require('fs');
const path = require('path');
const SCHEMES = require('./schemes');

// ---- colour maths (sRGB <-> OKLab/OKLCH, WCAG contrast) ------------------
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function hexToRgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
const rgbToHex = (rgb) => '#' + rgb.map(hex2).join('').toUpperCase();
function rgbToLab(rgb) {
  const [r, g, b] = rgb.map((v) => toLin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}
function labToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}
const inGamut = (lin) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
function labToRgb(lab) { return labToLinear(lab).map((v) => toGam(Math.max(0, Math.min(1, v))) * 255); }
const lchOf = (rgb) => { const [L, a, b] = rgbToLab(rgb); return [L, Math.hypot(a, b), Math.atan2(b, a)]; };
// OKLCH -> sRGB, pulling chroma in (not clipping channels) when out of gamut,
// so a lightened colour keeps its hue instead of going grey or shifting.
function lchToRgb([L, C, H]) {
  const lab = (c) => [L, c * Math.cos(H), c * Math.sin(H)];
  if (inGamut(labToLinear(lab(C)))) return labToRgb(lab(C));
  let lo = 0, hi = C;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inGamut(labToLinear(lab(mid)))) lo = mid; else hi = mid; }
  return labToRgb(lab(lo));
}
function mix(a, b, t) { // perceptual mix, t = share of b
  const A = rgbToLab(hexToRgb(a)), B = rgbToLab(hexToRgb(b));
  return rgbToHex(labToRgb(A.map((v, i) => v + (B[i] - v) * t)));
}
function over(fg, alpha, bg) { // fg at alpha composited over an opaque bg
  const F = hexToRgb(fg), G = hexToRgb(bg);
  return rgbToHex(F.map((v, i) => v * alpha + G[i] * (1 - alpha)));
}
const lum = (hex) => { const [r, g, b] = hexToRgb(hex).map((v) => toLin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
// Move a colour's lightness (same hue) until it reaches `min` against `bg`.
function fit(hex, bg, min, dir) {
  if (contrast(hex, bg) >= min) return hex.toUpperCase();
  const [L, C, H] = lchOf(hexToRgb(hex));
  const up = dir ? dir === 'up' : lum(bg) < 0.25;
  for (let d = 0.004; d <= 1; d += 0.004) {
    const L2 = up ? L + d : L - d;
    if (L2 < 0 || L2 > 1) break;
    const out = rgbToHex(lchToRgb([L2, C, H]));
    if (contrast(out, bg) >= min) return out;
  }
  return up ? '#FFFFFF' : '#000000';
}
const rgba = (hex, a) => `rgba(${hexToRgb(hex).join(', ')}, ${+a.toFixed(3)})`;

// ---- one scheme + mode -> tokens -------------------------------------------
// The minimums. Body text clears AAA; everything else that is ever read clears
// AA (4.5:1) against the glass it actually sits on, not the bare background.
const MIN = { ink: 7, ink2: 5, ink3: 4.5, accentText: 4.5, soft: 3.2, label: 3.6, labelEnd: 2.8 };

function tokens(scheme, modeName) {
  const m = scheme[modeName];
  const dark = modeName === 'dark';
  const [bg0, bg1] = m.bg;

  // What the glass is made of. Dark: light poured over the night, faintly
  // tinted with the scheme's own text colour. Light: frosted white.
  const tint = dark ? mix('#FFFFFF', m.text, 0.35) : '#FFFFFF';
  const lineInk = dark ? tint : m.text;
  // The darkest surface text has to survive on, used for every check below.
  const card = dark ? over(tint, 0.10, bg0) : over('#FFFFFF', 0.62, bg0);
  const cardAlt = dark ? bg1 : over('#FFFFFF', 0.62, bg1);
  const worst = (c) => (contrast(c, card) < contrast(c, cardAlt) ? card : cardAlt);

  const ink = fit(m.text, worst(m.text), MIN.ink);
  const ink2 = fit(m.text2 || mix(m.text, bg0, 0.3), worst(m.text2 || m.text), MIN.ink2);
  const ink3 = fit(m.text3 || mix(m.text, bg0, 0.45), worst(m.text3 || m.text), MIN.ink3);
  const textFit = (c) => fit(c, worst(c), MIN.accentText);

  // Labels on the gradient: white or a deep shade of the night, whichever
  // reads better across the stops the label actually sits over. If neither
  // clears the bar, the stops move (same hues) until it does.
  const night = dark ? mix(bg0, '#000000', 0.35) : mix(m.text, '#000000', 0.2);
  const minOver = (label, stops) => Math.min(...stops.slice(0, 3).map((s) => contrast(label, s)));
  const onGrad = m.label === 'light' ? '#FFFFFF' : m.label === 'dark' ? night
    : minOver('#FFFFFF', m.grad) >= minOver(night, m.grad) ? '#FFFFFF' : night;
  const labelIsLight = onGrad === '#FFFFFF';
  const grad = m.grad.map((s, i) => {
    const need = i < 3 ? MIN.label : MIN.labelEnd;
    return contrast(onGrad, s) >= need ? s.toUpperCase() : fit(s, onGrad, need, labelIsLight ? 'down' : 'up');
  });
  const soft = (m.soft || m.grad).map((s) => fit(s, worst(s), MIN.soft));

  const glowAlpha = m.glowAlpha || (dark ? [0.30, 0.18, 0.12] : [0.20, 0.14, 0.12]);
  const t = {
    'color-scheme': dark ? 'dark' : 'light',
    '--bg-0': bg0.toUpperCase(),
    '--bg-1': bg1.toUpperCase(),
    // opaque surfaces that float over everything (toolbars, the status pill)
    '--raise': dark ? mix(bg0, m.text, 0.10) : mix('#FFFFFF', bg0, 0.12),
    '--raise-2': dark ? mix(bg0, m.text, 0.14) : '#FFFFFF',
    // the fill under a glowing gradient border (prompt box, composer)
    '--well': dark ? mix(bg0, m.text, 0.05) : mix('#FFFFFF', bg0, 0.18),
    // recessed: inputs, receipts, the address bar
    '--inset': dark ? rgba(mix(bg0, '#000000', 0.45), 0.5) : rgba('#FFFFFF', 0.72),
    '--surf': dark ? rgba(tint, 0.06) : rgba('#FFFFFF', 0.66),
    '--surf-b': dark ? rgba(tint, 0.035) : rgba('#FFFFFF', 0.5),
    '--surf-2': dark ? rgba(tint, 0.05) : rgba('#FFFFFF', 0.62),
    '--surf-3': dark ? rgba(tint, 0.09) : rgba(m.text, 0.06),
    '--surf-4': dark ? rgba(tint, 0.13) : rgba(m.text, 0.09),
    '--line': rgba(lineInk, dark ? 0.09 : 0.10),
    '--line-2': rgba(lineInk, dark ? 0.15 : 0.16),
    '--line-3': rgba(lineInk, dark ? 0.26 : 0.28),
    '--hi': dark ? rgba(tint, 0.07) : rgba('#FFFFFF', 0.9),
    '--ink': ink,
    '--ink-2': ink2,
    '--ink-3': ink3,
    '--accent': m.accent.toUpperCase(),
    '--accent-ink': textFit(m.accent),
    '--accent-2': m.accent2.toUpperCase(),
    '--accent-2-ink': textFit(m.accent2),
    '--warm': m.warm.toUpperCase(),
    '--warm-ink': textFit(m.warm),
    '--danger': m.danger.toUpperCase(),
    '--danger-ink': textFit(m.danger),
    '--g1': grad[0], '--g2': grad[1], '--g3': grad[2], '--g4': grad[3],
    '--on-grad': onGrad,
    '--s1': soft[0], '--s2': soft[1] || soft[0], '--s3': soft[2] || soft[soft.length - 1],
    '--glow-1': rgba(m.glow[0], glowAlpha[0]),
    '--glow-2': rgba(m.glow[1], glowAlpha[1]),
    '--glow-3': rgba(m.glow[2], glowAlpha[2]),
    '--glow-4': rgba(m.glow[0], glowAlpha[0] * 0.48),
    // coloured light under the gradient buttons and around the white page
    '--shine-1': rgba(grad[1], dark ? 0.62 : 0.36),
    '--shine-2': rgba(grad[0], dark ? 0.5 : 0.28),
    '--shadow': dark ? 'rgba(0, 0, 0, 0.5)' : rgba(m.text, 0.14),
    '--shadow-2': dark ? 'rgba(0, 0, 0, 0.72)' : rgba(m.text, 0.22),
    '--paper-edge': dark ? 'rgba(255, 255, 255, 0.6)' : rgba(m.text, 0.14),
    '--ring': rgba(m.accent, dark ? 0.55 : 0.6),
    '--sel': rgba(m.accent, dark ? 0.32 : 0.26),
    '--scroll': rgba(lineInk, dark ? 0.16 : 0.2),
  };
  const checks = {
    ink: contrast(ink, worst(ink)), ink2: contrast(ink2, worst(ink2)), ink3: contrast(ink3, worst(ink3)),
    accentInk: contrast(t['--accent-ink'], worst(t['--accent-ink'])),
    accent2Ink: contrast(t['--accent-2-ink'], worst(t['--accent-2-ink'])),
    warmInk: contrast(t['--warm-ink'], worst(t['--warm-ink'])),
    dangerInk: contrast(t['--danger-ink'], worst(t['--danger-ink'])),
    label: Math.min(...grad.slice(0, 3).map((s) => contrast(onGrad, s))),
    labelEnd: contrast(onGrad, grad[3]),
  };
  const moved = [];
  const note = (name, from, to) => { if (from.toUpperCase() !== to.toUpperCase()) moved.push(`${name} ${from.toUpperCase()}->${to}`); };
  note('text', m.text, ink); note('text2', m.text2 || ink2, ink2); note('text3', m.text3 || ink3, ink3);
  note('accent text', m.accent, t['--accent-ink']); note('accent2 text', m.accent2, t['--accent-2-ink']);
  note('warm text', m.warm, t['--warm-ink']); note('danger text', m.danger, t['--danger-ink']);
  m.grad.forEach((s, i) => note('grad' + (i + 1), s, grad[i]));
  return { tokens: t, checks, moved, card };
}

// ---- output ----------------------------------------------------------------
function render() {
  const head = [
    '/* GENERATED by `npm run themes` from tools/themes/schemes.js — do not edit.',
    '   One block per colour scheme and mode. <html data-scheme data-mode> picks',
    '   one; nothing else in the stylesheets names a colour.',
    '   Monkeytype-derived palettes: github.com/monkeytypegame/monkeytype. */',
    '',
  ];
  const blocks = [];
  const list = [];
  const report = [];
  for (const s of SCHEMES) {
    const entry = { id: s.id, name: s.name, source: s.source, blurb: s.blurb, modes: {} };
    for (const mode of ['dark', 'light']) {
      const r = tokens(s, mode);
      const sel = s.id === SCHEMES[0].id && mode === 'dark'
        ? `:root, [data-scheme="${s.id}"][data-mode="${mode}"]`
        : `[data-scheme="${s.id}"][data-mode="${mode}"]`;
      blocks.push(`${sel} {\n` + Object.entries(r.tokens).map(([k, v]) => `  ${k}: ${v};`).join('\n') + '\n}');
      const t = r.tokens;
      entry.modes[mode] = {
        bg: [t['--bg-0'], t['--bg-1']], card: r.card, ink: t['--ink'], ink2: t['--ink-2'], ink3: t['--ink-3'],
        accent: t['--accent'], accent2: t['--accent-2'], warm: t['--warm'],
        grad: [t['--g1'], t['--g2'], t['--g3'], t['--g4']], onGrad: t['--on-grad'],
        glow: [t['--glow-1'], t['--glow-2'], t['--glow-3']],
      };
      report.push({ id: s.id, mode, checks: r.checks, moved: r.moved });
    }
    list.push(entry);
  }
  return {
    css: head.join('\n') + blocks.join('\n\n') + '\n',
    json: JSON.stringify({ default: SCHEMES[0].id, schemes: list }, null, 2) + '\n',
    report,
  };
}

const ROOT = path.join(__dirname, '..', '..');
const OUT = {
  css: path.join(ROOT, 'public', 'themes.css'),
  json: path.join(ROOT, 'public', 'themes.json'),
  copilotCss: path.join(ROOT, 'browser-copilot', 'public', 'themes.css'),
};

if (require.main === module) {
  const { css, json, report } = render();
  fs.writeFileSync(OUT.css, css);
  fs.writeFileSync(OUT.json, json);
  if (fs.existsSync(path.dirname(OUT.copilotCss))) fs.writeFileSync(OUT.copilotCss, css);
  for (const r of report) {
    const c = r.checks;
    console.log(`${(r.id + ' ' + r.mode).padEnd(18)} ink ${c.ink.toFixed(1)}  ink2 ${c.ink2.toFixed(1)}  ink3 ${c.ink3.toFixed(1)}  accent ${c.accentInk.toFixed(1)}  label ${c.label.toFixed(1)}/${c.labelEnd.toFixed(1)}`
      + (r.moved.length ? `\n${' '.repeat(18)} adjusted: ${r.moved.join(', ')}` : ''));
  }
  console.log(`\nwrote ${path.relative(ROOT, OUT.css)}, ${path.relative(ROOT, OUT.json)}, ${path.relative(ROOT, OUT.copilotCss)}`);
}

module.exports = { render, tokens, contrast, MIN, OUT, SCHEMES };
