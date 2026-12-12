// Live check that a long chat stays sendable. THROWAWAY server, temp chats /
// docs / memory / settings — never Will's real ones. No browser needed.
//
// What broke: one chat grew to 113 screenshots + two PDFs (~19 MB re-sent on
// every step) and his connection dropped every message. Three layers now
// keep a chat light; each is checked here against a real Claude session:
//
//   A. settings   — Claude Code is told to summarise past COPILOT_COMPACT_WINDOW
//                   and the retry count is the one we set.
//   B. tidy       — with the threshold forced low, a chat that passes it is
//                   summarised mid-conversation and still knows what was said.
//   C. lighten    — a chat that comes back after a restart resumes a COPY of
//                   its session with the old pictures cleared; the original
//                   session file is untouched; it still knows what was said.
//   D. recover    — a turn the connection kills is sent again by itself on a
//                   lightened session, then on a fresh one with the transcript.
//   E. dead API   — a real unreachable API shows a plain error, never
//                   "API Error…" as Claude's words, and does not loop.
//
// RIG_MODEL (default haiku). Roughly 30-60c. `node tools/check-longchat-live.mjs C D`
// runs only the named phases.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2).map((s) => s.toUpperCase());
const wants = (p) => !only.length || only.includes(p);
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'longchat-rig-'));
const deadCdp = await freePort(); // nothing listens: no browser in this test
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ model: process.env.RIG_MODEL || 'haiku' }));
const sessDir = path.join(os.homedir(), '.claude', 'projects', ROOT.replace(/[^a-zA-Z0-9]/g, '-'));
const sessionsBefore = new Set(fs.existsSync(sessDir) ? fs.readdirSync(sessDir) : []);
const sessionFile = (id) => path.join(sessDir, id + '.jsonl');

const seenSessions = new Set(); // every session id this rig's servers reported
let fails = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };

async function boot(extraEnv = {}) {
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), COPILOT_CDP_PORT: String(deadCdp), COPILOT_CHATS_DIR: path.join(tmp, 'chats'), COPILOT_DOCS_DIR: path.join(tmp, 'docs'), COPILOT_DESKTOP_DIR: path.join(tmp, 'Desktop'), COPILOT_SETTINGS: path.join(tmp, 'settings.json'), COPILOT_MEMORY: path.join(tmp, 'memory.json') };
  for (const k of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC)/.test(k)) delete env[k];
  Object.assign(env, { COPILOT_DEBUG_CONTEXT: '1' }, extraEnv);
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', (d) => process.stdout.write('[server!] ' + d));
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 300)); try { if ((await fetch(`http://127.0.0.1:${port}/api/status`)).ok) break; } catch {} }
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { port, child, ws };
}
async function shut(srv) {
  try { srv.ws.close(); srv.child.kill(); } catch {}
  await new Promise((r) => setTimeout(r, 1200));
}

function turn(ws, chatId, text, attachments, { timeout = 300000 } = {}) {
  const events = [];
  return new Promise((resolve) => {
    let finished = null;
    const result = () => ({ done: finished || { timeout: true }, events, text: events.filter((e) => e.type === 'text').map((e) => e.text).join('\n'), notices: events.filter((e) => e.type === 'notice').map((e) => e.text), errors: events.filter((e) => e.type === 'error').map((e) => e.message), debug: events.filter((e) => e.type === 'debug_context').pop() });
    const onMsg = (d) => {
      const m = JSON.parse(d.toString());
      if (m.chatId !== chatId) return;
      events.push(m);
      if (m.type === 'ready' && m.sessionId) seenSessions.add(m.sessionId);
      if (m.type === 'tool') console.log('  tool:', m.name, JSON.stringify(m.input).slice(0, 110));
      if (m.type === 'text') console.log('  claude:', m.text.slice(0, 200).replace(/\n/g, ' '));
      if (m.type === 'notice') console.log('  notice:', m.text);
      if (m.type === 'error') console.log('  error:', m.message);
      if (m.type === 'debug_context') console.log('  context:', JSON.stringify(m));
      if (m.type === 'debug_retry') console.log('  retry:', m.attempt, 'of', m.max);
      if (m.type === 'turn_done') {
        finished = m;
        // the context report follows the turn; give it a moment
        setTimeout(() => { ws.off('message', onMsg); clearTimeout(timer); resolve(result()); }, 2500);
      }
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ type: 'chat', chatId, text, attachments }));
    const timer = setTimeout(() => { ws.off('message', onMsg); resolve(result()); }, timeout);
  });
}

async function upload(srv, filename, buf) {
  return fetch(`http://127.0.0.1:${srv.port}/api/upload`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ filename, content_base64: buf.toString('base64') }),
  }).then((r) => r.json());
}

// A real PNG: the top half one solid colour, the bottom half noise (so the
// file is big — noise does not compress — like a real screenshot is).
function png(w, h, [r, g, b]) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const o = row + 1 + x * 3;
      if (y < h / 2) { raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } else { raw[o] = Math.random() * 256; raw[o + 1] = Math.random() * 256; raw[o + 2] = Math.random() * 256; }
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const COLOURS = { red: [220, 30, 30], green: [30, 170, 60], blue: [40, 70, 220], yellow: [240, 210, 40], purple: [140, 50, 190] };

// What a saved session file holds for the model.
function mediaIn(id) {
  let images = 0, notes = 0, bytes = 0;
  if (!fs.existsSync(sessionFile(id))) return { exists: false, images, notes, bytes };
  for (const line of fs.readFileSync(sessionFile(id), 'utf8').split('\n')) {
    if (!line) continue;
    let d; try { d = JSON.parse(line); } catch { continue; }
    const walk = (n) => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (n && typeof n === 'object') {
        if ((n.type === 'image' || n.type === 'document') && n.source && typeof n.source.data === 'string') { images++; bytes += n.source.data.length; }
        if (n.type === 'text' && typeof n.text === 'string' && n.text.includes('cleared to keep this chat light')) notes++;
        Object.values(n).forEach(walk);
      }
    };
    walk(d.message);
  }
  return { exists: true, images, notes, bytes };
}
const chatFile = (id) => {
  const c = JSON.parse(fs.readFileSync(path.join(tmp, 'chats', id + '.json'), 'utf8'));
  for (const sid of [c.sessionId, c.ownSession]) if (sid && sid !== process.env.RIG_REAL_SESSION) seenSessions.add(sid);
  return c;
};

let srv;
try {
  // ---- A. the settings reach Claude Code ------------------------------------
  if (wants('A')) {
    console.log('\n== A. settings ==');
    srv = await boot();
    const t = await turn(srv.ws, 'seta', 'Reply with just the word ok.');
    check('A turn finished', t.done.ok === true);
    check('A auto-tidy is on', t.debug?.auto === true, JSON.stringify(t.debug || {}));
    check('A it will tidy well before the old 1M window', typeof t.debug?.threshold === 'number' && t.debug.threshold > 50000 && t.debug.threshold <= 150000, 'threshold ' + t.debug?.threshold);
    check('A the chat file remembers how big the chat is', chatFile('seta').ctx > 1000, 'ctx ' + chatFile('seta').ctx);
    await shut(srv);
  }

  // ---- B. a chat past the threshold is summarised and carries on ------------
  if (wants('B')) {
    console.log('\n== B. tidy ==');
    // Smallest window Claude Code accepts, then forced down to a quarter of
    // it, so a couple of long files cross the line.
    srv = await boot({ COPILOT_COMPACT_WINDOW: '100000', CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: process.env.RIG_PCT || '25' });
    const CODE = 'HERON-' + Math.floor(1000 + Math.random() * 9000);
    const filler = (seed) => Array.from({ length: 900 }, (_, i) => `Line ${i} of ${seed}: the quick brown fox ${i * 7919 % 1000} jumps over the lazy dog near pier ${i % 37}.`).join('\n');
    const f1 = await upload(srv, 'harbour log one.txt', Buffer.from(filler('log one')));
    const f2 = await upload(srv, 'harbour log two.txt', Buffer.from(filler('log two')));
    const t1 = await turn(srv.ws, 'tidy', `The code word for today is ${CODE}. Remember it for this chat only (no need to save it). Now read this file and tell me how many lines it has, in one short sentence.`, [f1.path]);
    check('B turn 1 finished', t1.done.ok === true, 'context ' + JSON.stringify(t1.debug || {}));
    const t2 = await turn(srv.ws, 'tidy', 'Now read this second file too and tell me how many lines it has, in one short sentence.', [f2.path]);
    check('B turn 2 finished', t2.done.ok === true);
    const t3 = await turn(srv.ws, 'tidy', 'What was the code word I gave you at the start? Answer with just the code word.');
    const allNotices = [...t1.notices, ...t2.notices, ...t3.notices];
    check('B the chat was tidied on the way (notice shown)', allNotices.some((n) => /tidying it up/.test(n)), allNotices.join(' | ') || 'no notice');
    check('B after tidying it still knows the code word', t3.text.includes(CODE), t3.text.slice(0, 100));
    check('B the chat got smaller', typeof t3.debug?.total === 'number' && t3.debug.total < 45000, 'now ' + t3.debug?.total + ' tokens');
    await shut(srv);
  }

  // ---- C. coming back after a restart: a lightened copy ---------------------
  let chatC = null;
  if (wants('C') || wants('D')) {
    console.log('\n== C. lighten on return ==');
    srv = await boot();
    const CODE = 'OSPREY-' + Math.floor(1000 + Math.random() * 9000);
    const names = ['red', 'green', 'blue', 'yellow'];
    const ups = [];
    for (const n of names) ups.push(await upload(srv, `card ${names.indexOf(n) + 1}.png`, png(640, 480, COLOURS[n])));
    const t1 = await turn(srv.ws, 'light', `The code word for today is ${CODE} — remember it for this chat only (no need to save it). Then open each of these 4 pictures and tell me the colour of the TOP half of each, in order, one word each.`, ups.map((u) => u.path));
    check('C turn 1 finished', t1.done.ok === true);
    check('C it really looked at the pictures', /red/i.test(t1.text) && /blue/i.test(t1.text), t1.text.slice(0, 120));
    const before = chatFile('light');
    const original = before.sessionId;
    const m0 = mediaIn(original);
    check('C the saved session holds the 4 pictures', m0.images >= 4, JSON.stringify(m0));
    await shut(srv);

    srv = await boot();
    const t2 = await turn(srv.ws, 'light', 'What was the code word I gave you? And what colour was the top of the first picture? Answer in one short line.');
    const after = chatFile('light');
    check('C after a restart the chat is on a NEW session id (a copy)', !!after.sessionId && after.sessionId !== original, `${original.slice(0, 8)} → ${String(after.sessionId).slice(0, 8)}`);
    check('C the copy is marked as ours', after.ownSession === after.sessionId);
    const m1 = mediaIn(after.sessionId);
    check('C the copy kept only the newest 2 pictures', m1.exists && m1.images === 2 && m1.notes >= 2, JSON.stringify(m1));
    check('C the original session file is untouched', mediaIn(original).images === m0.images && mediaIn(original).bytes === m0.bytes);
    check('C it still knows the code word', t2.text.includes(CODE), t2.text.slice(0, 120));
    check('C it still knows what it said about the pictures', /red/i.test(t2.text), t2.text.slice(0, 120));
    check('C no "API Error" anywhere', !/API Error/i.test(t1.text + t2.text) && !t2.errors.length);
    chatC = { CODE, original, copy: after.sessionId };
    await shut(srv);
  }

  // ---- D. a turn the connection kills is sent again by itself ---------------
  if (wants('D') && chatC) {
    console.log('\n== D. recover ==');
    // D1: one drop. New pictures arrive in the failing turn, so there is
    // something to clear; the lightened session answers the re-sent message.
    srv = await boot({ COPILOT_TEST_DROP_NEXT: '1' });
    const ups = [];
    for (const n of ['purple', 'green', 'red']) ups.push(await upload(srv, `late card ${n}.png`, png(640, 480, COLOURS[n])));
    const t1 = await turn(srv.ws, 'light', 'Open these 3 new pictures and tell me the colour of the top half of each, in order, one word each.', ups.map((u) => u.path));
    const mid = chatFile('light');
    check('D1 the dropped turn was picked up without an error', t1.done.ok === true && !t1.errors.length, t1.errors.join(' | '));
    check('D1 the page was told what happened', t1.notices.some((n) => /cleared out its old screenshots/.test(n)), t1.notices.join(' | ') || 'no notice');
    check('D1 the chat moved to another lightened copy', mid.sessionId !== chatC.copy && mid.ownSession === mid.sessionId, `${chatC.copy.slice(0, 8)} → ${String(mid.sessionId).slice(0, 8)}`);
    await new Promise((r) => setTimeout(r, 7000)); // the removal looks twice (see slim.discard)
    check('D1 our previous copy was removed', !fs.existsSync(sessionFile(chatC.copy)));
    check('D1 the original is still there', fs.existsSync(sessionFile(chatC.original)));
    check('D1 the re-sent message got its answer', /purple/i.test(t1.text), t1.text.slice(-160).replace(/\n/g, ' '));
    const said = mid.messages.filter((m) => m.role === 'you').length;
    check('D1 the transcript holds the question once', mid.messages.filter((m) => m.role === 'you' && /3 new pictures/.test(m.text)).length === 1, said + ' user messages');
    await shut(srv);

    // D2: two drops, the chat counted as heavy. First rung: lighten (there
    // are new pictures to clear). Second rung: a fresh session with the
    // transcript.
    srv = await boot({ COPILOT_TEST_DROP_NEXT: '2', COPILOT_HEAVY_TOKENS: '1' });
    const ups2 = [];
    for (const n of ['blue', 'yellow', 'purple']) ups2.push(await upload(srv, `last card ${n}.png`, png(640, 480, COLOURS[n])));
    const t2 = await turn(srv.ws, 'light', 'Open these 3 pictures, then tell me the code word I gave you at the very start of this chat. Answer with just the code word.', ups2.map((u) => u.path));
    const end = chatFile('light');
    check('D2 the twice-dropped turn still got through', t2.done.ok === true && !t2.errors.length, t2.errors.join(' | '));
    check('D2 first it lightened the chat', t2.notices.some((n) => /cleared out its old screenshots/.test(n)), t2.notices.join(' | ') || 'no notice');
    check('D2 the page was told it started fresh', t2.notices.some((n) => /starting this chat fresh/.test(n)), t2.notices.join(' | ') || 'no notice');
    check('D2 the fresh session is not marked as a copy', !end.ownSession && !!end.sessionId && end.sessionId !== mid.sessionId);
    check('D2 from the transcript alone it still knows the code word', t2.text.includes(chatC.CODE), t2.text.slice(-120).replace(/\n/g, ' '));
    await shut(srv);

    // D3: three drops — the ladder ends, with one plain error and no loop.
    srv = await boot({ COPILOT_TEST_DROP_NEXT: '3', COPILOT_HEAVY_TOKENS: '1' });
    const t3 = await turn(srv.ws, 'light', 'Say the word done.');
    check('D3 after two recoveries it stops and says so plainly', t3.errors.length === 1 && /Could not reach Claude/.test(t3.errors[0]), t3.errors.join(' | '));
    check('D3 the turn ended (the chat is not stuck busy)', !!t3.done && !t3.done.timeout && t3.done.ok === false);
    await shut(srv);
  }

  // ---- E. a really unreachable API -----------------------------------------
  if (wants('E')) {
    console.log('\n== E. dead API ==');
    const dead = await freePort();
    srv = await boot({ ANTHROPIC_BASE_URL: `http://127.0.0.1:${dead}`, CLAUDE_CODE_MAX_RETRIES: '1' });
    const t = await turn(srv.ws, 'dead', 'Reply with just the word ok.', undefined, { timeout: 180000 });
    const retry = t.events.filter((e) => e.type === 'debug_retry').pop();
    check('E the turn ended', !!t.done && !t.done.timeout, JSON.stringify(t.done));
    check('E a plain error was shown', t.errors.length === 1, t.errors.join(' | '));
    check('E "API Error" never appears as Claude\'s words', !/API Error/i.test(t.text));
    check('E the retry count is the one we set', !retry || retry.max === 1, retry ? `max ${retry.max}` : 'no retry event seen');
    const saved = chatFile('dead');
    check('E the transcript holds the question and no fake answer', saved.messages.length === 1 && saved.messages[0].role === 'you', JSON.stringify(saved.messages.map((m) => m.role)));
    await shut(srv);
  }
  // ---- F. a REAL oversized session comes back (only when asked for) ---------
  // RIG_REAL_SESSION=<session id> RIG_MODEL=sonnet node tools/check-longchat-live.mjs F
  // The real file is only read: the server resumes a lightened COPY, which is
  // removed afterwards. No browser is attached, so nothing can be acted on.
  if (only.includes('F') && process.env.RIG_REAL_SESSION) {
    console.log('\n== F. a real oversized session ==');
    const real = process.env.RIG_REAL_SESSION;
    const statBefore = fs.statSync(sessionFile(real));
    const mark = 'RIGCHECK-' + Math.floor(100000 + Math.random() * 900000);
    fs.mkdirSync(path.join(tmp, 'chats'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'chats', 'real.json'), JSON.stringify({ id: 'real', title: 'rig copy', sessionId: real, messages: [{ role: 'you', text: '(earlier conversation)', at: new Date().toISOString() }] }));
    srv = await boot();
    const t = await turn(srv.ws, 'real', `(${mark}) Do not use any tools for this. In two short sentences: what were we working on in this chat, and what was the last thing you did?`, undefined, { timeout: 480000 });
    const after = chatFile('real');
    check('F the turn finished without an error', t.done.ok === true && !t.errors.length, t.errors.join(' | ') || JSON.stringify(t.done));
    check('F it came back on a lightened copy', !!after.sessionId && after.sessionId !== real && after.ownSession === after.sessionId);
    const m = mediaIn(after.sessionId);
    check('F the copy holds at most 2 pictures', m.exists && m.images <= 2, JSON.stringify(m) + ' file ' + (fs.existsSync(sessionFile(after.sessionId)) ? (fs.statSync(sessionFile(after.sessionId)).size / 1e6).toFixed(2) + ' MB' : 'missing'));
    check('F the long chat was tidied on the way in', t.notices.some((n) => /tidying it up/.test(n)), t.notices.join(' | ') || 'no notice');
    check('F it is now a small chat', typeof t.debug?.total === 'number' && t.debug.total < 117000, 'now ' + t.debug?.total + ' tokens');
    check('F it still knows what the chat was about', t.text.length > 40, t.text.slice(0, 300).replace(/\n/g, ' '));
    const statAfter = fs.statSync(sessionFile(real));
    check('F the real session file is untouched', statAfter.size === statBefore.size && statAfter.mtimeMs === statBefore.mtimeMs, `${statBefore.size} bytes`);
    await shut(srv);
  }
} finally {
  try { await shut(srv); } catch {}
  // The SDK saved this rig's sessions beside Will's real ones; take ours out —
  // only files that are new since the rig began AND are a session this rig's
  // own servers reported, or mention the rig's temp folder. Twice: a Claude
  // process that is shutting down writes a last line, which brings its file
  // back after the first sweep.
  const sweep = () => {
    let removed = 0;
    try {
      for (const f of fs.existsSync(path.join(tmp, 'chats')) ? fs.readdirSync(path.join(tmp, 'chats')) : []) {
        try { chatFile(f.slice(0, -5)); } catch {}
      }
      for (const f of fs.readdirSync(sessDir)) {
        if (sessionsBefore.has(f) || !f.endsWith('.jsonl')) continue;
        const full = path.join(sessDir, f);
        const mine = seenSessions.has(f.slice(0, -6)) || fs.readFileSync(full, 'utf8').includes(path.basename(tmp));
        if (mine) { fs.rmSync(full, { force: true }); fs.rmSync(full.slice(0, -6), { recursive: true, force: true }); removed++; }
      }
    } catch { /* nothing saved */ }
    return removed;
  };
  let removed = sweep();
  await new Promise((r) => setTimeout(r, 7000));
  removed += sweep();
  console.log(`\n(removed ${removed} rig session file(s))`);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
console.log(fails ? `\n${fails} FAILED` : '\nall green');
process.exit(fails ? 1 : 0);
