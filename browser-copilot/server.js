// Browser Copilot — chat with a headless Claude Code session that can see and
// fill in your Chrome tabs. Serves the UI, the tab-list API, and a WebSocket
// that bridges the chat to a Claude Agent SDK session.
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import * as chrome from './lib/chrome.js';
import * as docs from './lib/docs.js';
import * as chats from './lib/chats.js';
import { MODELS, currentModel, writeSettings } from './lib/settings.js';
import { ChatSession } from './lib/claude.js';
import * as slim from './lib/slim.js';
import { getSessionInfo } from '@anthropic-ai/claude-agent-sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4321;

const app = express();
app.use(express.json({ limit: '30mb' })); // attachments arrive base64 in the body
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/status', async (req, res) => {
  res.json({ chrome: await chrome.isChromeUp(), browser: chrome.browserName() });
});

app.get('/api/tabs', async (req, res) => {
  try {
    res.json({ ok: true, tabs: await chrome.listTabs() });
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

// ---- documents, model, attachments ----------------------------------------
app.get('/api/docs', (req, res) => {
  try {
    res.json({ ok: true, docs: docs.listDocs() });
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

app.get('/api/docs/content', (req, res) => {
  try {
    const name = String(req.query.name || '');
    // Office files are ZIPs — show their words, not their bytes.
    if (/\.(docx|pptx|xlsx)$/i.test(name)) {
      const r = docs.readFile(name);
      const content = r.kind === 'docx' ? r.content.replace(/^\[\d+\](?: \([^)]*\))? ?/gm, '').replace(/^\(empty\)$/gm, '') : r.content;
      return res.json({ ok: true, name, content });
    }
    res.json({ ok: true, ...docs.readDoc(name) });
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

// The file itself, for previewing a PDF or picture inside the page. The path
// comes from docs.fileForServing (a checked name inside the folder).
app.get('/api/docs/file', (req, res) => {
  const f = docs.fileForServing(req.query.name);
  if (!f || !f.type) return res.status(404).json({ ok: false, error: 'No previewable file with that name.' });
  res.setHeader('content-type', f.type);
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-disposition', 'inline');
  fs.createReadStream(f.path).pipe(res);
});

// Opens a document with whatever app the machine uses for that type. The
// path always comes from docs.docPath (a checked name inside the folder),
// never from the request.
app.post('/api/docs/open', (req, res) => {
  const p = docs.docPath(req.body && req.body.name);
  if (!p) return res.json({ ok: false, error: 'No document with that name.' });
  try {
    // "start" is a cmd builtin on Windows, not a program — same shape as
    // Slate's own openers.
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', p], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [p], { detached: true, stdio: 'ignore' }).unref();
    }
    res.json({ ok: true });
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

app.get('/api/model', (req, res) => {
  res.json({ ok: true, model: currentModel(), models: MODELS });
});

app.post('/api/model', (req, res) => {
  const model = req.body && req.body.model;
  if (!MODELS.includes(model)) return res.json({ ok: false, error: 'Unknown model.' });
  writeSettings({ model });
  res.json({ ok: true, model });
});

app.post('/api/upload', (req, res) => {
  try {
    res.json(docs.saveAttachment(req.body && req.body.filename, req.body && req.body.content_base64));
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

// Saved conversations, so the page can rebuild its chats after any reload.
app.get('/api/chats', (req, res) => {
  try {
    res.json({ ok: true, chats: chats.listChats() });
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

app.post('/api/new-tab', async (req, res) => {
  try {
    res.json({ ok: true, tab: await chrome.openTab((req.body && req.body.url) || undefined) });
  } catch (err) {
    res.json({ ok: false, error: String(err.message || err) });
  }
});

// `startUrl` (http/https only) is the page to open in the launched browser —
// Slate passes its own address when it hosts the copilot, so one Launch gives
// Will a window that has Slate AND his tabs, and everything he does in that
// window is what the copilot sees. His everyday Opera can never be attached
// to (Chromium 136+ refuses remote debugging on a default profile), so the
// copilot's window has to BE the everyday one; this is what makes that easy.
function startUrlFrom(body) {
  const u = body && typeof body.startUrl === 'string' ? body.startUrl.trim() : '';
  return /^https?:\/\//i.test(u) ? u : null;
}
// Open `url` in the copilot browser unless a tab already has it. Session
// restore brings Will's old tabs back — Slate included, once he's used it
// there — so launching WITH the url as an argument made a second Slate tab.
async function ensureTab(url) {
  if (!url) return;
  try {
    const want = url.replace(/\/+$/, '');
    const tabs = await chrome.listTabs();
    if (!tabs.some((t) => t.url.replace(/\/+$/, '') === want)) await chrome.openTab(url);
  } catch { /* the tab is a nicety; the launch itself already succeeded */ }
}
app.post('/api/launch-chrome', async (req, res) => {
  const startUrl = startUrlFrom(req.body);
  if (await chrome.isChromeUp()) {
    await ensureTab(startUrl);
    return res.json({ ok: true, alreadyRunning: true });
  }
  chrome.launchChrome();
  // Wait for the DevTools port. A cold Opera with Will's profile (session
  // restore, extensions) takes 15-30s on his Mac; the old 10s cap reported
  // "did not come up" while it was still coming up.
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await chrome.isChromeUp()) {
      // Give session restore a moment to list its tabs before deciding
      // whether the start page is missing.
      await new Promise((r) => setTimeout(r, 1500));
      await ensureTab(startUrl);
      return res.json({ ok: true });
    }
  }
  res.json({ ok: false, error: `${chrome.browserName()} did not come up on the DevTools port after 45s. If a copilot browser window is already open from before, close it and try again.` });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// SESSIONS OUTLIVE THE PAGE. The copilot lives in an iframe that Slate tears
// down every time Will switches Slate tabs, so a per-connection session map
// meant Claude forgot everything on every navigation. Sessions live here at
// module scope, events go to whichever connection is current, transcripts go
// to disk (lib/chats.js), and a session that died — server restart, idle
// reaping — is handed the story so far on its next message.
const sessions = new Map(); // chatId -> ChatSession
let uiSend = null; // the send() of the most recent connection

function flushTurn(chatId, session) {
  if (session.__turnBuf && session.__turnBuf.length) {
    chats.appendMessage(chatId, 'claude', session.__turnBuf.join('\n\n'));
    session.__turnBuf = [];
  }
}

// A chat coming back (server restart, idle reaping) RESUMES its saved Claude
// Code session, which still holds every file it read and every tool result.
// Replaying the words was the old way and it forgot documents: the story
// said "I read your worksheet" without the worksheet. The replay is now
// only the fallback for a session that cannot be found.
async function canResume(sessionId) {
  if (!sessionId) return false;
  try {
    return !!(await getSessionInfo(sessionId, { dir: process.cwd() }));
  } catch {
    return false;
  }
}

const starting = new Map(); // chatId -> Promise<ChatSession>, so two quick messages share one start

// ---- keeping a long chat sendable -------------------------------------------
// Three layers, because one chat grew to ~19 MB per request and Will's
// connection then dropped every message ("API Error: Connection dropped"):
//  1. Claude Code summarises its own chat past COMPACT_WINDOW (lib/claude.js).
//  2. A chat coming back sheds its old screenshots and PDFs first (lib/slim.js
//     — on a copy; the original session file is never touched).
//  3. If a turn still dies on the connection, recover() below lightens the
//     chat and sends the message again, then falls back to a fresh session
//     that is handed the transcript. Only after both does the user see an
//     error.
const DROPPED = /connection|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|socket|no response|timed? ?out|network|fetch failed|too large|too long|\b413\b/i;
const HEAVY_TOKENS = Number(process.env.COPILOT_HEAVY_TOKENS) || 40000; // below this a chat is not the reason a request failed
const HEAVY_BYTES = 1500000;

function plainError(apiError) {
  if (DROPPED.test(apiError)) return 'Could not reach Claude — the internet connection keeps dropping. Check the Wi-Fi and send that again.';
  return 'Claude could not answer: ' + String(apiError).replace(/^API Error:\s*/i, '');
}

// The tab a message is about: its label for the header, and a fresh snapshot
// so Claude can act without a read_page round trip.
async function tabContext(tabId) {
  let tabLabel = null;
  let snapshot = null;
  if (tabId) {
    try {
      const tab = (await chrome.listTabs()).find((t) => t.id === tabId);
      if (tab) tabLabel = `"${tab.title}" — ${tab.url}`;
      snapshot = await chrome.readPage(tabId);
    } catch {
      // Chrome not reachable; Claude's tools will report it.
    }
  }
  return { tabLabel, snapshot };
}

function onSessionEvent(chatId, s, event) {
  // A session that has been replaced or closed has nothing more to say.
  if (sessions.get(chatId) !== s) return;
  if (event.type === 'ready') chats.setSessionId(chatId, event.sessionId);
  if (event.type === 'text') s.__turnBuf.push(event.text);
  if (event.type === 'tidying') {
    if (uiSend) uiSend({ type: 'notice', chatId, text: 'This chat is getting long — tidying it up so it stays quick. One moment…' });
    return;
  }
  if (event.type === 'tidied') return;
  if (event.type === 'retrying') {
    if (uiSend) uiSend({ type: 'notice', chatId, text: 'The connection is shaky — still trying…' });
    return;
  }
  if (event.type === 'turn_done') {
    flushTurn(chatId, s);
    if (event.contextTokens) chats.update(chatId, { ctx: event.contextTokens });
    if (!event.apiError && s.__last && (s.__last.dropped || 0) < (Number(process.env.COPILOT_TEST_DROP_NEXT) || 0)) {
      // Live checks only: pretend the connection dropped on this turn.
      s.__last.dropped = (s.__last.dropped || 0) + 1;
      event = { ...event, ok: false, apiError: 'API Error: Connection dropped (ECONNRESET)' };
    }
    if (event.apiError) {
      if (recover(chatId, s, event.apiError)) return; // still working on it; the chat stays busy
      if (uiSend) uiSend({ type: 'error', chatId, message: plainError(event.apiError) });
      event = { ...event, subtype: null }; // already explained in words
    }
    s.__last = null;
  }
  if (uiSend) uiSend({ ...event, chatId });
}

// Start the Claude session behind a chat. fresh: do not resume the saved one.
async function openSession(chatId, { fresh = false } = {}) {
  const cwd = process.cwd();
  const stored = chats.getChat(chatId);
  let resume = !fresh && (await canResume(stored?.sessionId)) ? stored.sessionId : null;
  if (resume) {
    // Layer 2: screenshots from before the break are stale, and they and any
    // opened PDFs are most of what makes a returning chat heavy.
    const light = await slim.lighten(resume, cwd).catch(() => null);
    if (light) {
      if (stored.ownSession === resume) slim.discard(resume, cwd); // our own older copy
      resume = light.sessionId;
      chats.update(chatId, { sessionId: resume, ownSession: resume });
    }
  } else if (stored?.ownSession) {
    // Starting over: a lightened copy this app made earlier is done with.
    slim.discard(stored.ownSession, cwd);
    chats.update(chatId, { ownSession: null });
  }
  // The model picker applies to chats started after it changes.
  const s = new ChatSession((event) => onSessionEvent(chatId, s, event), currentModel(), { resume, chatId });
  s.__turnBuf = [];
  // No session to resume but a transcript on disk: hand it the story.
  s.__needsReplay = !resume && !!(stored && stored.messages && stored.messages.length);
  s.start();
  sessions.set(chatId, s);
  return s;
}

async function getSession(chatId) {
  let session = sessions.get(chatId);
  if (starting.has(chatId)) session = await starting.get(chatId);
  if (!session) {
    starting.set(chatId, openSession(chatId).finally(() => starting.delete(chatId)));
    session = await starting.get(chatId);
  }
  session.lastUsed = Date.now();
  return session;
}

// Is the API reachable at all? Any answer counts — this only tells "the
// chat is too heavy for this connection" apart from "there is no internet".
async function online() {
  try {
    await fetch('https://api.anthropic.com/', { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    return false;
  }
}

// Layer 3. Returns true when it has taken the failed turn over (the caller
// then says nothing to the page: the chat is still busy, with a notice up).
function recover(chatId, s, apiError) {
  const last = s.__last;
  if (!last || !DROPPED.test(apiError) || (last.step || 0) >= 2) return false;
  const cwd = process.cwd();
  const giveUp = (message) => {
    if (uiSend) {
      uiSend({ type: 'error', chatId, message: message || plainError(apiError) });
      uiSend({ type: 'turn_done', chatId, ok: false, subtype: null });
    }
    s.__last = null;
    return s;
  };
  const run = (async () => {
    // No internet at all is not something a lighter chat fixes — say so and
    // leave the chat exactly as it is.
    if (!process.env.COPILOT_TEST_DROP_NEXT && !(await online())) {
      return giveUp('No internet connection right now, so Claude could not be reached. Nothing was lost — send that again once you are back online.');
    }
    const stored = chats.getChat(chatId);
    const heavy = (s.contextTokens || stored?.ctx || 0) >= HEAVY_TOKENS
      || (stored?.sessionId ? slim.sessionBytes(stored.sessionId, cwd) >= HEAVY_BYTES : false);
    let next = null;
    if (!last.step) {
      last.step = 1;
      // First: drop this chat's screenshots and PDFs and try the same
      // session again. Nothing that was said is lost.
      const light = stored?.sessionId ? await slim.lighten(stored.sessionId, cwd, { minBytes: 64 * 1024 }).catch(() => null) : null;
      if (light) {
        if (stored.ownSession === stored.sessionId) slim.discard(stored.sessionId, cwd);
        chats.update(chatId, { sessionId: light.sessionId, ownSession: light.sessionId });
        next = {
          say: 'The connection dropped — this chat had grown too heavy for it. I cleared out its old screenshots and I am picking up where it left off…',
          text: '[The connection dropped while you were working on my last message. Old screenshots and opened files were cleared from this chat to make it lighter. Look at the page first to see where things stand, then carry on — do not repeat steps that are already done.]\n\n' + last.text,
        };
      }
    }
    if (!next && heavy) {
      // Second: a brand-new session, handed the transcript.
      last.step = 2;
      const story = chats.transcriptFor(chatId);
      next = {
        fresh: true,
        say: 'Still not getting through, so I am starting this chat fresh from its notes and carrying on…',
        text: (story
          ? '[This chat is continuing in a fresh session because the old one grew too big to send. The conversation so far:\n' + story + '\nEnd of the earlier conversation.]\n\n'
          : '')
          + '[The connection dropped before you finished answering my last message. Look at the page first to see where things stand, then carry on with it — do not repeat steps that are already done, and do not mention this note.]\n\n' + last.text,
      };
    }
    if (!next) return giveUp();
    if (uiSend) uiSend({ type: 'notice', chatId, text: next.say });
    try { s.dispose(); } catch { /* already gone */ }
    sessions.delete(chatId);
    const ns = await openSession(chatId, { fresh: !!next.fresh });
    ns.__needsReplay = false; // the story, if needed, is already in next.text
    ns.__last = last;
    ns.lastUsed = Date.now();
    const ctx = await tabContext(last.tabId);
    ns.sendMessage(next.text, last.tabId, ctx.tabLabel, ctx.snapshot, last.attachments);
    return ns;
  })().catch(() => giveUp());
  const tracked = run.finally(() => { if (starting.get(chatId) === tracked) starting.delete(chatId); });
  starting.set(chatId, tracked);
  return true;
}

// An idle session still holds a hidden claude process; let long-quiet ones
// go. The transcript stays, so the chat resumes seamlessly when poked.
setInterval(() => {
  for (const [id, s] of sessions) {
    if (Date.now() - (s.lastUsed || 0) > 3 * 60 * 60 * 1000) {
      try { s.dispose(); } catch { /* already gone */ }
      sessions.delete(id);
    }
  }
}, 15 * 60 * 1000).unref();

wss.on('connection', (ws) => {
  const send = (event) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(event));
  };
  uiSend = send; // chat events follow the newest page

  // One live view per connection — the screencast dies with the socket.
  let watcher = null;
  const stopWatching = () => {
    if (watcher) { try { watcher.stop(); } catch { /* already gone */ } watcher = null; }
  };

  send({ type: 'connected' });

  ws.on('message', async (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    const chatId = msg.chatId || 'default';

    if (msg.type === 'chat' && typeof msg.text === 'string' && msg.text.trim()) {
      const { tabLabel, snapshot } = await tabContext(msg.tabId);
      // Attachment paths must be files the upload endpoint produced — never
      // an arbitrary path a page script could have slipped into the message.
      const attachments = (Array.isArray(msg.attachments) ? msg.attachments : [])
        .filter((p) => typeof p === 'string' && p.startsWith(docs.ATTACH_DIR + path.sep) && fs.existsSync(p))
        .slice(0, 8);
      const session = await getSession(chatId);
      let text = msg.text.trim();
      // A resuming session gets the story so far BEFORE this message is
      // added to the transcript, so the current question isn't in it twice.
      if (session.__needsReplay) {
        session.__needsReplay = false;
        const story = chats.transcriptFor(chatId);
        if (story) {
          text = '[This chat is continuing after a restart. The conversation so far:\n'
            + story
            + '\nEnd of the earlier conversation — pick up naturally from there and do not mention this note.]\n\n'
            + text;
        }
      }
      chats.appendMessage(chatId, 'you', msg.text.trim(), attachments);
      chats.setTabId(chatId, msg.tabId || null);
      // Kept until the turn ends well, so a turn the connection kills can be
      // sent again by recover().
      session.__last = { text: msg.text.trim(), tabId: msg.tabId || null, attachments };
      session.sendMessage(text, msg.tabId || null, tabLabel, snapshot, attachments);
    } else if (msg.type === 'interrupt') {
      const stopped = sessions.get(chatId);
      const ok = await stopped?.interrupt();
      if (stopped) flushTurn(chatId, stopped); // keep whatever it had said
      send({ type: 'interrupted', ok: !!ok, chatId });
    } else if (msg.type === 'select_tab') {
      const session = sessions.get(chatId);
      if (session) session.currentTabId = msg.tabId || null;
      chats.setTabId(chatId, msg.tabId || null);
    } else if (msg.type === 'close_chat') {
      sessions.get(chatId)?.dispose();
      sessions.delete(chatId);
      chats.deleteChat(chatId); // closing a chat forgets it on purpose
    } else if (msg.type === 'watch_tab') {
      // Live view of the dropdown's tab (rides along as msg.tabId so the
      // right tab is pinned from the first frame). Opera is never touched.
      stopWatching();
      try {
        watcher = await chrome.watchView(
          (data, meta) => send({ type: 'frame', data, meta }),
          (tabId, title, url, pinned) => send({ type: 'watching', tabId, title, url, pinned })
        );
        if (typeof msg.tabId === 'string' && msg.tabId) await watcher.pin(msg.tabId);
      } catch (err) {
        send({ type: 'watch_error', error: String(err.message || err) });
      }
    } else if (msg.type === 'unwatch_tab') {
      stopWatching();
    } else if (msg.type === 'view_tab' && typeof msg.tabId === 'string' && msg.tabId) {
      // The dropdown changed: show that tab in the viewer.
      try {
        if (watcher) await watcher.pin(msg.tabId);
      } catch { /* tab may be gone; a closed pin falls back on its own */ }
    } else if (msg.type === 'input' && msg.event) {
      // Clicks/typing from the live view go to the tab being streamed.
      const target = (watcher && watcher.current()) || null;
      if (target) {
        try { await chrome.sendInput(target, msg.event); } catch { /* best-effort */ }
      }
    }
  });

  ws.on('close', () => {
    stopWatching();
    // Sessions deliberately survive the page going away — see above.
    if (uiSend === send) uiSend = null;
  });
});

server.listen(PORT, () => {
  console.log(`\n  Browser Copilot running → http://localhost:${PORT}\n`);
});
