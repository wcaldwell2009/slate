// Keeping a long chat light enough to send.
//
// Claude Code re-sends the WHOLE conversation on every step — every
// screenshot and every PDF it was ever shown, as base64. Will's lab chat
// reached 113 screenshots and two PDFs: about 19 MB uploaded per step, until
// his connection could no longer carry it ("API Error: Connection dropped").
//
// A saved session is a .jsonl file, one message per line. lighten() makes a
// COPY of it (the SDK's own forkSession — the original is never touched) and
// replaces the old pictures and PDFs in the copy with one line of text
// saying what was there. Everything that was SAID, and every text result,
// stays. The last couple of screenshots stay too: they may still be current.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { forkSession, deleteSession } from '@anthropic-ai/claude-agent-sdk';

export const KEEP_IMAGES = 2;

const IMAGE_NOTE = '[An earlier screenshot was here. It was cleared to keep this chat light — take a new screenshot if you need to see the page.]';
const fileNote = (p) => `[A file was shown here earlier${p ? ` (${p})` : ''}. Its pages were cleared to keep this chat light — open it again only if you really need it.]`;

// Where Claude Code keeps this folder's sessions (same rule the live checks
// use to tidy up after themselves).
export function sessionPath(sessionId, cwd) {
  const root = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(root, 'projects', path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-'), sessionId + '.jsonl');
}

export function sessionBytes(sessionId, cwd) {
  try { return fs.statSync(sessionPath(sessionId, cwd)).size; } catch { return 0; }
}

const isMedia = (b) => !!b && typeof b === 'object' && (b.type === 'image' || b.type === 'document')
  && !!b.source && typeof b.source === 'object' && b.source.type === 'base64' && typeof b.source.data === 'string';

// Does this message carry a picture (and no PDF) for the model? Those are
// the lines the "keep the newest few" rule counts.
function carries(content, type) {
  if (!Array.isArray(content)) return false;
  return content.some((b) => (isMedia(b) && b.type === type)
    || (b && typeof b === 'object' && b.type === 'tool_result' && carries(b.content, type)));
}

// Swap every base64 picture/PDF under `node` for a line of text. Returns the
// number of base64 characters dropped.
function strip(node, note) {
  let dropped = 0;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const b = node[i];
      if (isMedia(b)) {
        dropped += b.source.data.length;
        node[i] = { type: 'text', text: b.type === 'image' ? IMAGE_NOTE : note };
      } else {
        dropped += strip(b, note);
      }
    }
  } else if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) dropped += strip(node[k], note);
  }
  return dropped;
}

async function eachLine(file, fn) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  let i = 0;
  for await (const line of rl) fn(line, i++);
}

// Rewrite one session file in place (or just measure it with dryRun).
// Lines that hold no base64 are copied through untouched, byte for byte.
export async function slimFile(file, { keepImages = KEEP_IMAGES, dryRun = false } = {}) {
  // Pass 1: which lines show the model a picture? The newest few are kept.
  const pictureLines = [];
  await eachLine(file, (line, i) => {
    if (!line.includes('"base64"')) return;
    let d;
    try { d = JSON.parse(line); } catch { return; }
    const content = d && d.message && d.message.content;
    if (carries(content, 'image') && !carries(content, 'document')) pictureLines.push(i);
  });
  const keep = new Set(keepImages > 0 ? pictureLines.slice(-keepImages) : []);

  // Pass 2: write the lighter copy.
  const tmp = file + '.slim-tmp';
  const out = dryRun ? null : fs.createWriteStream(tmp, { encoding: 'utf8' });
  let dropped = 0;
  let changed = 0;
  await eachLine(file, (line, i) => {
    let text = line;
    if (!keep.has(i) && line.includes('"base64"')) {
      let d = null;
      try { d = JSON.parse(line); } catch { /* not ours to judge — copy it through */ }
      if (d && typeof d === 'object') {
        const where = d.toolUseResult && d.toolUseResult.file && d.toolUseResult.file.filePath;
        let n = strip(d, fileNote(typeof where === 'string' ? where : ''));
        // The Read tool also keeps the raw file beside its result.
        const f = d.toolUseResult && d.toolUseResult.file;
        if (f && typeof f === 'object' && typeof f.base64 === 'string' && f.base64) { n += f.base64.length; f.base64 = ''; }
        if (n) { dropped += n; changed++; text = JSON.stringify(d); }
      }
    }
    if (out) out.write(text + '\n');
  });
  if (out) {
    await new Promise((resolve, reject) => { out.on('error', reject); out.end(resolve); });
    if (changed) fs.renameSync(tmp, file);
    else fs.rmSync(tmp, { force: true });
  }
  return { dropped, changed, kept: keep.size, pictures: pictureLines.length };
}

// A lighter copy of a saved session, ready to resume. Returns
// { sessionId, dropped } or null when there was nothing worth dropping (or
// anything went wrong — the caller then simply resumes the original).
export async function lighten(sessionId, cwd, { keepImages = KEEP_IMAGES, minBytes = 256 * 1024 } = {}) {
  const src = sessionPath(sessionId, cwd);
  if (!fs.existsSync(src)) return null;
  const plan = await slimFile(src, { keepImages, dryRun: true });
  if (plan.dropped < minBytes) return null;
  let forkId = null;
  try {
    forkId = (await forkSession(sessionId, { dir: cwd })).sessionId;
    const dst = sessionPath(forkId, cwd);
    if (!fs.existsSync(dst)) throw new Error('the copy was not where it was expected');
    const done = await slimFile(dst, { keepImages });
    return { sessionId: forkId, from: sessionId, dropped: done.dropped, bytes: sessionBytes(forkId, cwd) };
  } catch {
    if (forkId) { try { await deleteSession(forkId, { dir: cwd }); } catch { /* nothing to remove */ } }
    return null;
  }
}

// Remove a copy lighten() made, once a newer one has replaced it. The Claude
// process that was using it may still be shutting down and writes a last
// line on its way out — which brings the file back — so look again shortly.
export async function discard(sessionId, cwd) {
  const remove = async () => {
    try { await deleteSession(sessionId, { dir: cwd }); } catch { /* already gone */ }
    try { fs.rmSync(sessionPath(sessionId, cwd), { force: true }); } catch { /* already gone */ }
  };
  await remove();
  setTimeout(remove, 6000).unref();
}
