#!/usr/bin/env node
// Photographs a design mockup. Static HTML only — this starts no server and
// touches nothing but its own folders.
//
//   node shoot.mjs <slug> "<Folder Name>" [page-number]
//
// Every N-name.html in _mockup-source/<slug>/ is opened in a THROWAWAY
// headless Chrome (own temp profile, own free port, closed afterwards — never
// the copilot's browser on 9222) with the viewport set to exactly 1440x820,
// about what Will's MacBook Air shows inside a browser window, and saved at
// 2x as design-options/<Folder Name>/<N Name>.png. It also says when a page
// is wider or taller than the window, which is how clipped layouts show up.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [slug, folderName, onlyPage] = process.argv.slice(2);
if (!slug || !folderName) { console.error('usage: node shoot.mjs <slug> "<Folder Name>" [page-number]'); process.exit(2); }
const src = path.join(here, slug);
const out = process.env.SHOT_OUT ? path.resolve(process.env.SHOT_OUT) : path.join(here, '..', folderName);
const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')].find((p) => fs.existsSync(p));
if (!CHROME) { console.error('Chrome not found'); process.exit(2); }
if (!fs.existsSync(src)) { console.error('no such mockup folder: ' + src); process.exit(2); }
const W = Number(process.env.SHOT_W) || 1440;
const H = Number(process.env.SHOT_H) || 820;
const pages = fs.readdirSync(src).filter((f) => /^\d+-.+\.html$/.test(f) && (!onlyPage || f.startsWith(String(onlyPage) + '-'))).sort();
if (!pages.length) { console.error('no N-name.html pages in ' + src); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = await freePort();
if ([9222, 4173, 4174, 4321].includes(port)) { console.error('refusing a port Slate uses'); process.exit(2); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-shot-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--mute-audio', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

let failed = 0;
try {
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250);
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      target = list.find((t) => t.type === 'page');
    } catch { /* not up yet */ }
  }
  if (!target) throw new Error('headless Chrome did not come up');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('could not connect to Chrome')); });
  let seq = 0;
  const waiting = new Map();
  const listeners = new Set();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method) for (const l of listeners) l(m);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const once = (method, ms = 20000) => new Promise((res) => { const l = (m) => { if (m.method === method) { listeners.delete(l); res(true); } }; listeners.add(l); setTimeout(() => { listeners.delete(l); res(false); }, ms); });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: Number(process.env.SHOT_SCALE) || 2, mobile: false });
  const problems = [];
  listeners.add((m) => { if (m.method === 'Runtime.exceptionThrown') problems.push('page error: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || '').split('\n')[0]); });

  for (const page of pages) {
    const m = page.match(/^(\d+)-(.+)\.html$/);
    const nice = m[1] + ' ' + m[2].replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const png = path.join(out, nice + '.png');
    problems.length = 0;
    try {
      const loaded = once('Page.loadEventFired');
      await send('Page.navigate', { url: pathToFileURL(path.join(src, page)).href });
      await loaded;
      // fonts in, two frames drawn, a beat for images
      await send('Runtime.evaluate', { awaitPromise: true, expression: `(async () => { try { await document.fonts.ready; } catch {} await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise(r => setTimeout(r, 450)); })()` });
      const info = await send('Runtime.evaluate', { returnByValue: true, expression: `(() => { const d = document.documentElement; const bad = [...document.fonts].filter(f => f.status === 'error').map(f => f.family); return { w: innerWidth, h: innerHeight, sw: d.scrollWidth, sh: d.scrollHeight, badFonts: [...new Set(bad)] }; })()` });
      const v = info.result.value;
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(png, Buffer.from(shot.data, 'base64'));
      const notes = [];
      if (v.sw > v.w + 1) notes.push(`WIDER than the window (${v.sw}px of ${v.w}px) — something is overflowing sideways`);
      if (v.sh > v.h + 1) notes.push(`TALLER than the window (${v.sh}px of ${v.h}px) — the page itself scrolls; only the top ${v.h}px is in the picture`);
      if (v.badFonts.length) notes.push('fonts that failed to load: ' + v.badFonts.join(', '));
      notes.push(...problems);
      console.log('saved  ' + path.relative(path.join(here, '..'), png) + '  (' + Math.round(fs.statSync(png).size / 1024) + ' KB)' + (notes.length ? '\n   ! ' + notes.join('\n   ! ') : ''));
    } catch (err) {
      failed++;
      console.log('FAILED ' + page + '  ' + (err.message || err));
    }
  }
  ws.close();
} catch (err) {
  failed++;
  console.error(String(err.message || err));
} finally {
  try { chrome.kill(); } catch { /* already gone */ }
  await sleep(400);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
