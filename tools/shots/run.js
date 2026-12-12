'use strict';

// Look at Slate. Actually look at it.
//
// `npm run drive` clicks every button in the app, but it does it against a
// hand-rolled DOM with no layout engine — it can tell you a button exists and
// that clicking it throws nothing, and it can NEVER tell you the thing looks
// right. Two bugs got through exactly there: every paragraph landing on its own
// page (round 35) and a page fitting 27 lines where Word fits 23 (round 42).
//
// This drives a real browser. Headless Edge (or Chrome), real CSS, real layout,
// real fonts, and a PNG of every page so the result can be eyeballed.
//
// NEVER POINTED AT PORT 4173. It boots its own server on its own database with
// mock Canvas, because walking the app means clicking things, and clicking
// things in Slate marks work complete and saves drafts.
//
//   npm run shots            every page
//   npm run shots tests      just the pages whose name matches

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'dist', 'shots');
// Overridable, because a laptop is SHORTER than the desktop this was written
// on and short viewports are where the hand-in popup breaks. 1400x1000 stays
// the default so a plain `npm run shots` is unchanged.
const WIDTH = Number(process.env.SHOTS_WIDTH || 1400);
const HEIGHT = Number(process.env.SHOTS_HEIGHT || 1000);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Ports come from the OS, never from a guess. A fixed one is how this walked
// straight into the oldest trap in this project: a stray server left listening
// on the chosen port, the new server failing to bind, and the browser happily
// photographing the OLD code while every check came back green. It has bitten
// in rounds 18, 23 and again here.
function freePort() {
  return new Promise((resolve, reject) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

// ---- the browser ---------------------------------------------------------
function findBrowser() {
  const e = process.env;
  // Slate is developed on Windows and now also runs on a Mac, so this has to
  // find a browser on both. Absolute paths on darwin/linux, so the `base`
  // pairs below just use ''.
  const candidates = process.platform === 'darwin' ? [
    ['', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    ['', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
    ['', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
  ] : process.platform === 'linux' ? [
    ['', '/usr/bin/google-chrome'],
    ['', '/usr/bin/chromium'],
    ['', '/usr/bin/chromium-browser'],
  ] : [
    [e['ProgramFiles(x86)'], 'Microsoft\\Edge\\Application\\msedge.exe'],
    [e.ProgramFiles, 'Microsoft\\Edge\\Application\\msedge.exe'],
    [e.ProgramFiles, 'Google\\Chrome\\Application\\chrome.exe'],
    [e['ProgramFiles(x86)'], 'Google\\Chrome\\Application\\chrome.exe'],
    [e.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'],
  ];
  for (const [base, rel] of candidates) {
    if (base === undefined || base === null) continue;
    const p = base ? path.join(base, rel) : rel;
    try { if (fs.existsSync(p)) return p; } catch { /* keep looking */ }
  }
  return null;
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 2000 }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

// A very small DevTools Protocol client. Node has WebSocket built in, so this
// needs nothing installed — the same rule the rest of Slate follows.
class Devtools {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.waiting = new Map();
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      const pending = this.waiting.get(msg.id);
      if (!pending) return;
      this.waiting.delete(msg.id);
      if (msg.error) pending.reject(new Error(msg.error.message));
      else pending.resolve(msg.result);
    });
  }

  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('could not attach to the browser')), { once: true });
    });
    return new Devtools(ws);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.waiting.has(id)) { this.waiting.delete(id); reject(new Error(method + ' timed out')); }
      }, 20000);
    });
  }

  // Runs JS in the page and hands back the value.
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception
        ? r.exceptionDetails.exception.description || r.exceptionDetails.text
        : r.exceptionDetails.text);
    }
    return r.result ? r.result.value : undefined;
  }

  async shot(file) {
    // Long pages get photographed in full. Anything FIXED TO THE VIEWPORT does
    // not: stretching the shot to the scroll height of the page behind it
    // shrinks the thing being looked at down to a stamp, and a fixed element
    // only paints once anyway. That is the hand-in overlay and the corner chat
    // panel — both pin the shot to the viewport instead.
    const popupOpen = await this.eval(
      "const o=document.getElementById('overlay');"
      + "const c=document.querySelector('.chat-panel:not(.hidden)');"
      + "return !!c || !!(o && !o.classList.contains('hidden'));"
    ).catch(() => false);
    if (popupOpen) {
      const r0 = await this.send('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
      });
      fs.writeFileSync(file, Buffer.from(r0.data, 'base64'));
      return { file, height: HEIGHT };
    }
    const { contentSize } = await this.send('Page.getLayoutMetrics');
    const h = Math.min(4000, Math.max(HEIGHT, Math.ceil(contentSize.height)));
    const r = await this.send('Page.captureScreenshot', {
      format: 'png',
      // Only reach past the window when the page really is taller. Asked to on
      // a page that fits, Chrome sometimes paints a second copy of the top of
      // the page into the last stretch of the picture.
      captureBeyondViewport: h > HEIGHT,
      clip: { x: 0, y: 0, width: WIDTH, height: h, scale: 1 },
    });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return { file, height: h };
  }

  close() { try { this.ws.close(); } catch { /* already gone */ } }
}

// ---- the pages to walk ---------------------------------------------------
// Finds the slideshow project and leaves its id in `id`. Every slide step
// starts with this so it stands on its own.
const SLIDE_PROJECT = "closePanel(false);"
  + "const ps=await get('/api/projects');"
  + "const ds=await Promise.all(ps.map(p=>get('/api/projects/'+p.id)));"
  + "const s=ds.find(d=>d.build_mode==='slides'); const id = s && s.id;";

// The libraries are empty on a fresh database, which photographs nothing of
// the cards. This fills each one with a few projects of the user's own, some
// linked to a Canvas assignment, some with writing in — through the app's own
// endpoints, on the shots server's throwaway database.
const SEED_LIBRARY = "if(!(await get('/api/documents?kind=doc')).projects.length){"
  + "const mk=async(kind,title,u)=>{const r=await post('/api/documents',{kind});"
  + " await post('/api/documents/'+r.id+'/rename',{title});"
  + " if(u) await post('/api/documents/'+r.id+'/link',{class_id:u.class_id,assignment_id:u.canvas_id,assignment_name:u.name});"
  + " return r.id;};"
  + "const upD=(await get('/api/canvas/upcoming?kind=doc')).upcoming||[];"
  + "const g=await mk('doc','Gatsby and the green light',upD[0]);"
  + "await post('/api/assignments/'+g+'/draft',{html:'<p>'+'Fitzgerald uses the green light to show a hope that keeps moving further off. '.repeat(16)+'</p><p>'+'Gatsby reaches for it across the bay every single night. '.repeat(12)+'</p><p>'+'By the last page the light means something else entirely. '.repeat(8)+'</p>'});"
  + "const l=await mk('doc','Enzyme lab write-up',upD[1]);"
  + "await post('/api/assignments/'+l+'/draft',{html:'<p>'+'The enzyme worked fastest at body temperature and slowed when heated. '.repeat(9)+'</p>'});"
  + "await mk('doc','Notes for the debate',null);"
  + "const upS=(await get('/api/canvas/upcoming?kind=slides')).upcoming||[];"
  + "const d=await mk('slides','The Constitution in five ideas',upS[0]);"
  + "await post('/api/projects/'+d+'/slides',{slides:["
  + "{title:'The Constitution in five ideas',bullets:['American Government']},"
  + "{title:'Separation of powers',bullets:['Three branches, each with its own job','Each one can check the other two'],notes:'Start with Montesquieu.'},"
  + "{title:'Federalism',bullets:['Power split between nation and states','The Tenth Amendment keeps the rest']},"
  + "{title:'Popular sovereignty',bullets:['We the People','Power comes from the governed']},"
  + "{title:'Limited government',bullets:['The Bill of Rights','Rule of law']}]});"
  + "await mk('slides','Cell organelles review',null);"
  + "}";

// Opens the user's own slideshow (the one with slides in it).
const USER_DECK = "closePanel(false);" + SEED_LIBRARY
  + "const decks=(await get('/api/documents?kind=slides')).projects;"
  + "const deck=decks.find(x=>x.slide_count>2)||decks[0];";

// Puts a colour scheme on (the shots database is a throwaway).
const LOOK = (scheme, mode) => `await savePrefs({scheme:'${scheme}',mode:'${mode}',glow:'full'});`;

// Each step sets up the view in the page, then gets photographed. `setup` runs
// inside the browser and has the app's own state/render to work with.
const STEPS = [
  { name: 'documents', setup: LOOK('aurora', 'dark') + SEED_LIBRARY + "state.view='documents'; await render();" },
  { name: 'slideshows', setup: LOOK('aurora', 'dark') + SEED_LIBRARY + "state.view='slideshows'; await render();" },
  {
    // New document -> the Canvas class/assignment picker + editor.
    name: 'new-document',
    setup: "state.view='documents'; await render();"
      + "const r=await post('/api/documents',{kind:'doc'});"
      + "if(r&&r.ok){ state.view='work'; state.workId=r.id; await render(); await new Promise(x=>setTimeout(x,500)); }",
  },
  {
    name: 'assignment-editor',
    setup: "const t=await get('/api/today');"
      + "const ds=await Promise.all(t.assignments.map(a=>get('/api/assignments/'+a.id)));"
      + "const w=ds.find(d=>d.work_mode==='text')||ds[0];"
      + "state.view='work'; state.workId=w.id; await render();"
      + "await new Promise(r=>setTimeout(r,1800));", // let the page meter answer
  },
  {
    // The Ask Claude panel with a real conversation in it. The messages are put
    // straight into the database because this server has AI switched off; the
    // page then renders them through its own normal path.
    name: 'assignment-chat',
    arrange: (dbPath) => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(dbPath);
      const row = db.prepare("SELECT id FROM assignments WHERE work_mode='text' ORDER BY id LIMIT 1").get();
      if (!row) { db.close(); return; }
      db.prepare('DELETE FROM chat_messages WHERE assignment_id = ?').run(row.id);
      const add = (role, text) => db
        .prepare('INSERT INTO chat_messages (assignment_id, role, text, created_at) VALUES (?,?,?,?)')
        .run(row.id, role, text, new Date().toISOString());
      add('you', 'I do not really get what this is asking. Where do I even start?');
      add('claude', "Start with what it wants at the end: one worked answer per question, with the steps shown.\n\n"
        + 'The part people trip on is the second half, where you have to justify the method rather than just use it. '
        + 'Do the first question the way you normally would, then write one sentence saying why that method was the right one. '
        + 'If that sentence is hard to write, that is the bit to ask me about.\n\n'
        + 'Which question is giving you the most trouble?');
      add('you', 'the second one. can you fix my grammar first?');
      // A proofread turn, so the change log Slate appends gets photographed too.
      add('claude', 'Fixed three things, all mechanical. I left the wording alone — that is yours.\n\n'
        + 'Changed in your draft (3):\n'
        + '• "Their are three" → "There are three" — wrong word\n'
        + '• "the evidence show" → "the evidence shows" — subject-verb agreement\n'
        + '• "prove the the point" → "prove the point" — doubled word\n\n'
        + 'Now the reasoning. It holds up as far as it goes, but it stops one step short — you say the method '
        + 'works and never say why it beats the alternative, which is the thing being marked. '
        + 'What would you say the alternative gets wrong?');
      db.close();
    },
    setup: "state.chatOpen=false;"
      + "const t=await get('/api/today');"
      + "const ds=await Promise.all(t.assignments.map(a=>get('/api/assignments/'+a.id)));"
      + "const w=ds.find(d=>d.work_mode==='text')||ds[0];"
      + "state.view='work'; state.workId=w.id; await render();"
      + "await new Promise(r=>setTimeout(r,1500));"
      // Opened by clicking the launcher, not by setting the flag — the picture
      // should be of the thing the student actually does.
      + "const l=document.querySelector('.chat-launcher'); if(l) l.click();"
      + "await new Promise(r=>setTimeout(r,500));"
      + "const b=document.querySelector('.chat-input'); if(b) b.value='is that the same as what we did in class?';",
  },
  {
    // The corner launcher, shut, over a page of work — what it looks like when
    // the student is not using it.
    name: 'assignment-chat-closed',
    setup: "state.chatOpen=false;"
      + "const t=await get('/api/today');"
      + "const ds=await Promise.all(t.assignments.map(a=>get('/api/assignments/'+a.id)));"
      + "const w=ds.find(d=>d.work_mode==='text')||ds[0];"
      + "state.view='work'; state.workId=w.id; await render();"
      + "await new Promise(r=>setTimeout(r,1500));",
  },
  {
    name: 'assignment-with-files',
    setup: "const t=await get('/api/today');"
      + "const ds=await Promise.all(t.assignments.map(a=>get('/api/assignments/'+a.id)));"
      + "const w=ds.find(d=>d.files&&d.files.length);"
      + "if(w){ state.view='work'; state.workId=w.id; await render(); }",
  },
  {
    name: 'essay-editor',
    setup: "const ps=await get('/api/projects');"
      + "const ds=await Promise.all(ps.map(p=>get('/api/projects/'+p.id)));"
      + "const e=ds.find(d=>d.build_mode==='essay');"
      + "if(e){ state.view='project'; state.projectId=e.id; await render();"
      + " await new Promise(r=>setTimeout(r,1800)); }",
  },
  {
    // The hand-in popup with REAL WORK IN IT. The step above opens it on an
    // empty essay, so it only ever photographed "there is nothing to hand in
    // yet" and the document preview — the whole point of that screen — was
    // never in a single shot. That is how a broken preview reached Will.
    // The draft is written straight into the database because typing 600 words
    // through the editor here would be slow and flaky.
    name: 'hand-in-with-draft',
    arrange: (dbPath) => {
      const { DatabaseSync } = require('node:sqlite');
      const fsx = require('fs');
      const db = new DatabaseSync(dbPath);
      // EVERY essay, not the first one. The fixture has two, and `setup` below
      // opens whichever /api/projects lists first — which is not the lowest id.
      // Filling only one meant the popup opened on the empty one and
      // photographed "there is nothing to hand in yet" all over again.
      const rows = db.prepare("SELECT id FROM assignments WHERE build_mode='essay'").all();
      if (!rows.length) { db.close(); return; }
      const text = fsx.readFileSync(path.join(ROOT, 'test', 'sample-essay.txt'), 'utf8');
      const html = text.split(/\n\s*\n/).map((b) => '<p>' + b.replace(/\n/g, ' ')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>').join('');
      for (const row of rows) {
        db.prepare('UPDATE assignments SET draft_text = ?, draft_html = ?, essay_title = ? WHERE id = ?')
          .run(text, html, 'The Cost of Convenience', row.id);
      }
      db.close();
    },
    setup: "const ps=await get('/api/projects');"
      + "const ds=await Promise.all(ps.map(p=>get('/api/projects/'+p.id)));"
      + "const e=ds.find(d=>d.build_mode==='essay');"
      + "if(e){ state.view='project'; state.projectId=e.id; await render();"
      + " await openDownloadPopup('essay', e.id, null); await new Promise(r=>setTimeout(r,1800)); }",
  },
  {
    // The OTHER hand-in route. Save-to-Desktop and Submit-to-Canvas are two
    // screens sharing one page preview, and only the first was ever
    // photographed — so a change to fitPages could break this one silently.
    // Nothing is sent: the shot stops at the preview, and this server talks to
    // the recording mock anyway.
    name: 'submit-preview',
    arrange: (dbPath) => {
      const { DatabaseSync } = require('node:sqlite');
      const fsx = require('fs');
      const db = new DatabaseSync(dbPath);
      const rows = db.prepare("SELECT id FROM assignments WHERE build_mode='essay'").all();
      if (!rows.length) { db.close(); return; }
      const text = fsx.readFileSync(path.join(ROOT, 'test', 'sample-essay.txt'), 'utf8');
      const html = text.split(/\n\s*\n/).map((b) => '<p>' + b.replace(/\n/g, ' ')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>').join('');
      for (const row of rows) {
        db.prepare('UPDATE assignments SET draft_text = ?, draft_html = ?, essay_title = ? WHERE id = ?')
          .run(text, html, 'The Cost of Convenience', row.id);
      }
      db.close();
    },
    setup: "const ps=await get('/api/projects');"
      + "const ds=await Promise.all(ps.map(p=>get('/api/projects/'+p.id)));"
      + "const e=ds.find(d=>d.build_mode==='essay');"
      + "if(e){ state.view='project'; state.projectId=e.id; await render();"
      + " await openSubmitPreview('essay', e.id, 'My Essay', 'docx', null);"
      + " await new Promise(r=>setTimeout(r,2200)); }",
  },
  {
    name: 'hand-in-popup',
    setup: "const ps=await get('/api/projects');"
      + "const ds=await Promise.all(ps.map(p=>get('/api/projects/'+p.id)));"
      + "const e=ds.find(d=>d.build_mode==='essay');"
      + "if(e){ await openDownloadPopup('essay', e.id, null); await new Promise(r=>setTimeout(r,900)); }",
  },
  // Each step sets itself up from scratch. An earlier version had these three
  // share a project id through a global, so `npm run shots slides-handin`
  // silently photographed the Today page — a filtered run must give the same
  // picture as the full one.
  {
    name: 'slides-editor',
    setup: SLIDE_PROJECT + "if(id){ state.view='project'; state.projectId=id; await render();"
      + " await new Promise(r=>setTimeout(r,1200)); }",
  },
  {
    name: 'slides-handin',
    setup: SLIDE_PROJECT + "if(id){ state.view='project'; state.projectId=id; await render();"
      + " await openDownloadPopup('project', id, null); await new Promise(r=>setTimeout(r,900)); }",
  },
  {
    // Picking a card near the right-hand end has to drag the strip along so
    // the ones after it are still clickable.
    name: 'slides-handin-slide5',
    setup: SLIDE_PROJECT + "if(id){ state.view='project'; state.projectId=id; await render();"
      + " await openDownloadPopup('project', id, null); await new Promise(r=>setTimeout(r,900));"
      + " const t=[...document.querySelectorAll('.pv-thumb')];"
      + " if(t[4]) t[4].onclick(); await new Promise(r=>setTimeout(r,900)); }",
  },
  {
    name: 'slides-handin-slide3',
    setup: SLIDE_PROJECT + "if(id){ state.view='project'; state.projectId=id; await render();"
      + " await openDownloadPopup('project', id, null); await new Promise(r=>setTimeout(r,900));"
      + " const t=[...document.querySelectorAll('.pv-thumb')];"
      + " if(t[2]) t[2].onclick(); await new Promise(r=>setTimeout(r,400)); }",
  },
  {
    // The chat on a slideshow: the boxes it edits are the slide cards behind it.
    name: 'slides-chat',
    setup: SLIDE_PROJECT + "if(id){ state.chatOpen=false; state.view='project'; state.projectId=id; await render();"
      + " await new Promise(r=>setTimeout(r,1400));"
      + " const l=document.querySelector('.chat-launcher'); if(l) l.click();"
      + " await new Promise(r=>setTimeout(r,500));"
      + " const b=document.querySelector('.chat-input'); if(b) b.value='add two bullets to slide 4'; }",
  },
  {
    // The waiting state. chatSpark() is called directly because the real one
    // only appears while a request is in flight, and this server has AI off.
    name: 'slides-chat-thinking',
    setup: SLIDE_PROJECT + "if(id){ state.chatOpen=false; state.view='project'; state.projectId=id; await render();"
      + " await new Promise(r=>setTimeout(r,1400));"
      + " const l=document.querySelector('.chat-launcher'); if(l) l.click();"
      + " await new Promise(r=>setTimeout(r,400));"
      + " const b=document.querySelector('.chat-input'); if(b){ b.value='write notes for slide 3'; }"
      + " const st=document.querySelector('.chat-status'); if(st){ st.innerHTML=''; st.appendChild(chatSpark('Thinking...')); }"
      + " await new Promise(r=>setTimeout(r,300)); }",
  },
  {
    // The sources panel, open, with one row hovered so the box it backs up is
    // lit behind it. The conversation is put in by hand: this server runs with
    // SLATE_NO_AI=1 and cannot go and look anything up.
    name: 'slides-chat-sources',
    arrange: (dbPath) => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(dbPath);
      const row = db.prepare("SELECT id FROM assignments WHERE build_mode='slides' ORDER BY id LIMIT 1").get();
      if (!row) { db.close(); return; }
      const slides = [
        { title: 'The Great Compromise', bullets: ['U.S. History'], photo: false, notes: '' },
        { title: 'Why they argued', bullets: ['Virginia Plan: seats by population', 'New Jersey Plan: one vote per state', 'Small states feared being outvoted'], photo: false, notes: 'Set up the fight before the fix.' },
        { title: 'How it was settled', bullets: ['Two houses of Congress'], photo: false, notes: '' },
      ];
      db.prepare('UPDATE assignments SET slides_json=? WHERE id=?').run(JSON.stringify(slides), row.id);
      db.prepare('DELETE FROM chat_messages WHERE assignment_id = ?').run(row.id);
      const add = (role, text, sources) => db
        .prepare('INSERT INTO chat_messages (assignment_id, role, text, sources, created_at) VALUES (?,?,?,?,?)')
        .run(row.id, role, text, sources ? JSON.stringify(sources) : null, new Date().toISOString());
      add('you', 'put researched bullets on slide 2 about why they disagreed, and cite them');
      add('claude', 'Added 3 researched bullets to slide 2.' + String.fromCharCode(10,10)
        + String.fromCharCode(8203,8288,8203) + 'Updated bullets on slide 2.', [
        { title: 'U.S. Senate — A Great Compromise', url: 'https://www.senate.gov/artandhistory/history/minute/Great_Compromise.htm', where: 'slide2.bullets', quote: 'Small states feared being outvoted' },
        { title: 'U.S. Senate — The Virginia Plan, 1787', url: 'https://www.senate.gov/about/chronology/origins-1789/documents/virginia-plan.htm', where: 'slide2.bullets', quote: 'Virginia Plan: seats by population' },
        { title: 'National Constitution Center — Compromises of the Convention', url: 'https://constitutioncenter.org/education/classroom-resource-library', where: 'slide2.notes', quote: 'Set up the fight before the fix.' },
      ]);
      db.close();
    },
    setup: SLIDE_PROJECT + "if(id){ state.chatOpen=false; state.view='project'; state.projectId=id; await render();"
      + " await new Promise(r=>setTimeout(r,1400));"
      + " const l=document.querySelector('.chat-launcher'); if(l) l.click();"
      + " await new Promise(r=>setTimeout(r,700));"
      + " const b=document.querySelector('.src-btn'); if(b) b.click();"
      + " await new Promise(r=>setTimeout(r,300));"
      + " const rows=document.querySelectorAll('.src-row'); if(rows[0]) rows[0].onmouseenter();"
      + " await new Promise(r=>setTimeout(r,500)); }",
  },
  {
    // The Copilot tab. The server here is pointed at a dead port on purpose
    // (SLATE_COPILOT_URL below), so this deterministically photographs the
    // "not running yet" screen with the Start button. To look at the framed
    // copilot itself, run the real one and:
    //   SHOTS_COPILOT_URL=http://localhost:4321 npm run shots copilot
    name: 'copilot',
    setup: "state.view='copilot'; await render(); await new Promise(r=>setTimeout(r,600));",
  },
  {
    // The Marks bench with text pasted in that actually has marks in it,
    // including a sentence hidden in tag characters — the thing worth seeing.
    name: 'marks',
    setup: "state.view='marks'; await render();"
      + "const hid=[...'SECRET'].map(c=>String.fromCodePoint(0xE0000+c.charCodeAt(0))).join('');"
      + "const box=document.querySelector('.marks-input');"
      + "box.value='The American Dream is still achievable,\u200b but it has quietly'"
      + " +' become a race with staggered\u00a0starting lines.'+hid+'\u202e';"
      + "document.querySelectorAll('.marks-bar .btn')[0].click();"
      + "await new Promise(r=>setTimeout(r,1000));",
  },
  {
    // The same text after pressing Remove them — the before/after is the whole
    // point of the page, and only the "before" half was being photographed.
    name: 'marks-cleaned',
    setup: "state.view='marks'; await render();"
      + "const hid=[...'SECRET'].map(c=>String.fromCodePoint(0xE0000+c.charCodeAt(0))).join('');"
      + "const box=document.querySelector('.marks-input');"
      + "box.value='The American Dream is still achievable,\u200b but it has quietly'"
      + " +' become a race with staggered\u00a0starting lines.'+hid+'\u202e';"
      + "document.querySelectorAll('.marks-bar .btn')[1].click();"
      + "await new Promise(r=>setTimeout(r,1000));",
  },
  {
    // The Scan button mid-flight. A real scan returns too fast to photograph by
    // racing it, so the busy state is applied directly — the point is proving
    // the spinner renders as SVG and the label changes, not timing the request.
    name: 'marks-scanning',
    setup: "state.view='marks'; await render();"
      + "const box=document.querySelector('.marks-input');"
      + "box.value='Checking a long piece of writing…';"
      + "markBusy(document.querySelectorAll('.marks-bar .btn')[0], 'Scanning…');"
      + "await new Promise(r=>setTimeout(r,400));",
  },
  { name: 'api-page', setup: "state.view='api'; await render();" },
  { name: 'admin-page', setup: "state.view='admin'; await render();" },
  {
    // A slideshow of the user's own: the picker head, the strip, the big slide.
    name: 'user-slideshow',
    setup: USER_DECK + "state.chatOpen=false; state.view='project'; state.projectId=deck.id; await render();"
      + " await new Promise(r=>setTimeout(r,900));",
  },
  {
    name: 'user-slideshow-chat',
    setup: USER_DECK + "state.chatOpen=true; state.view='project'; state.projectId=deck.id; await render();"
      + " await new Promise(r=>setTimeout(r,900));",
  },
  {
    // A document of the user's own with writing in it, Ask Claude open.
    name: 'user-document',
    setup: "closePanel(false);" + SEED_LIBRARY
      + "const docs=(await get('/api/documents?kind=doc')).projects; const d=docs.find(x=>x.words>100)||docs[0];"
      + "state.chatOpen=true; state.view='work'; state.workId=d.id; await render();"
      + " await new Promise(r=>setTimeout(r,1800)); state.chatOpen=false;",
  },
  { name: 'settings', setup: "closePanel(false);" + LOOK('aurora', 'dark') + "state.view='settings'; await render();" },
  { name: 'settings-light', setup: "closePanel(false);" + LOOK('aurora', 'light') + "state.view='settings'; await render();" },
];

// Every colour scheme, dark and light, on the screens that show the most of
// it: the library, the writing page and the slideshow. Last, so each step
// before them runs in the default colours.
for (const sc of ['aurora', 'serika', 'rose-pine', 'catppuccin', 'nord', 'gruvbox']) {
  for (const m of ['dark', 'light']) {
    STEPS.push({ name: `look-${sc}-${m}-documents`, setup: "closePanel(false);" + LOOK(sc, m) + SEED_LIBRARY + "state.view='documents'; await render();" });
    STEPS.push({
      name: `look-${sc}-${m}-writing`,
      setup: "closePanel(false);" + LOOK(sc, m) + SEED_LIBRARY
        + "const docs=(await get('/api/documents?kind=doc')).projects; const d=docs.find(x=>x.words>100)||docs[0];"
        + "state.chatOpen=true; state.view='work'; state.workId=d.id; await render();"
        + " await new Promise(r=>setTimeout(r,1500)); state.chatOpen=false;",
    });
    STEPS.push({
      name: `look-${sc}-${m}-slides`,
      setup: USER_DECK + LOOK(sc, m) + "state.view='project'; state.projectId=deck.id; await render();"
        + " await new Promise(r=>setTimeout(r,700));",
    });
  }
}
// Watermarks has its own colour-coded labels; check they still read in a light
// scheme. Same text as marks-cleaned.
STEPS.push({
  name: 'marks-light',
  setup: LOOK('catppuccin', 'light') + (STEPS.find((x) => x.name === 'marks-cleaned') || {}).setup,
});
// The Copilot tab in a light scheme: the framed app is told the colours in its
// address, so it should come up matching. (A live copilot only with
// SHOTS_COPILOT_URL; otherwise this is the not-running state, in those colours.)
STEPS.push({
  name: 'copilot-nord-light',
  setup: "closePanel(false);" + LOOK('nord', 'light') + "state.view='copilot'; await render();"
    + " await new Promise(r=>setTimeout(r,2500));",
});
STEPS.push({ name: 'look-reset', setup: LOOK('aurora', 'dark') + "state.view='documents'; await render();" });
// The Canvas page when Canvas has stopped accepting the token. Shots run on mock
// Canvas, which never fails, so the page is handed a connected Canvas whose last
// check came back 401 (the real one is unchanged; the patch is put back after).
STEPS.push({
  name: 'canvas-trouble',
  setup: "closePanel(false);" + LOOK('aurora', 'dark')
    + "const realGet = get; get = async (u) => { const r = await realGet(u);"
    + " if (u === '/api/status') return { ...r, canvas_mode: 'real', last_sync: '2026-09-23T03:11:48.107Z',"
    + "   sync_error: { message: 'Canvas API 401 on /courses', at: new Date().toISOString() } };"
    + " if (u === '/api/canvas') return { ...r, connected: true, account_name: 'Sample Student',"
    + "   base_url: 'https://school.instructure.com', token_hint: 'Ab12' };"
    + " return r; };"
    + " await refreshStatus(); state.view='api'; await render(); get = realGet;",
});

// ---- run -----------------------------------------------------------------
(async () => {
  const only = process.argv[2];
  const steps = only ? STEPS.filter((s) => s.name.includes(only)) : STEPS;
  if (!steps.length) {
    console.error(`Nothing matches "${only}". Pages: ${STEPS.map((s) => s.name).join(', ')}`);
    process.exit(1);
  }

  const browser = findBrowser();
  if (!browser) { console.error('No Edge, Chrome or Chromium found.'); process.exit(1); }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slate-shots-'));
  fs.mkdirSync(OUT, { recursive: true });
  const PORT = await freePort();
  const CDP_PORT = await freePort();

  // --- its own server, its own database, mock Canvas. Never 4173.
  const server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      CANVAS_MODE: 'mock',
      SLATE_OPEN: '0',
      SLATE_NO_AI: '1',
      SLATE_NO_AUTOSYNC: '1',
      SLATE_DB_PATH: path.join(tmp, 'shots.db'),
      SLATE_DATA_DIR: tmp,
      SLATE_DESKTOP_DIR: tmp,
      // The Copilot tab photographs its "not running" state by default — a
      // dead port answers the same way every run, where the real copilot may
      // or may not be up. SHOTS_COPILOT_URL overrides for a live look.
      SLATE_COPILOT_URL: process.env.SHOTS_COPILOT_URL || 'http://127.0.0.1:1',
    },
    stdio: 'ignore',
  });

  const base = `http://127.0.0.1:${PORT}`;
  let up = false;
  for (let i = 0; i < 80; i++) {
    try { await getJson(base + '/api/status'); up = true; break; } catch { await wait(250); }
  }
  if (!up) { server.kill(); console.error('the server did not start'); process.exit(1); }

  const profile = path.join(tmp, 'profile');
  const chrome = spawn(browser, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await getJson(`http://127.0.0.1:${CDP_PORT}/json/list`);
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch { /* not up yet */ }
    await wait(250);
  }
  if (!target) { chrome.kill(); server.kill(); console.error('the browser never answered'); process.exit(1); }

  const dt = await Devtools.connect(target.webSocketDebuggerUrl);
  // The window size is not the page size: headless Chrome keeps some of the
  // window for itself, so a 1440x820 window had a ~730px page and every shot
  // ended in a dark band. Pin the page itself to exactly WIDTH x HEIGHT.
  await dt.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await dt.send('Page.enable');
  await dt.send('Runtime.enable');

  // Collect anything the page complains about — a screenshot that looks fine
  // can still be sitting on a thrown error.
  const problems = [];
  dt.ws.addEventListener('message', (ev) => {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      problems.push('exception: ' + (d.exception ? d.exception.description : d.text));
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      problems.push('console: ' + msg.params.args.map((a) => a.value || a.description).join(' '));
    }
  });

  await dt.send('Page.navigate', { url: base + '/' });
  await wait(2500);

  console.log(`Slate on ${base}, shooting ${steps.length} page(s) into dist/shots\n`);
  const results = [];
  for (const step of steps) {
    const before = problems.length;
    try {
      // A step can arrange something the app itself cannot produce here — the
      // shots server runs with SLATE_NO_AI=1, so a conversation has to be put
      // into the database rather than had. Runs in Node, not the page.
      if (step.arrange) await step.arrange(path.join(tmp, 'shots.db'), base);
      await dt.eval(step.setup);
      await wait(700);
      const file = path.join(OUT, step.name + '.png');
      const { height } = await dt.shot(file);
      const errs = problems.slice(before);
      results.push({ name: step.name, height, errors: errs });
      console.log(`  ${errs.length ? 'ERR ' : 'ok  '}${step.name.padEnd(22)} ${WIDTH}x${height}`
        + (errs.length ? '   ' + errs[0].slice(0, 120) : ''));
    } catch (err) {
      results.push({ name: step.name, errors: [err.message] });
      console.log(`  ERR ${step.name.padEnd(22)} ${err.message}`);
    }
  }

  const bad = results.filter((r) => r.errors && r.errors.length);
  console.log(`\n${results.length - bad.length}/${results.length} pages drawn clean`);
  if (bad.length) {
    console.log('\nProblems:');
    for (const b of bad) b.errors.forEach((e) => console.log(`  ${b.name}: ${e}`));
  }
  console.log(`\nPNGs: ${OUT}`);

  dt.close();
  chrome.kill();
  server.kill();
  await wait(400);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows lock */ }
  process.exit(bad.length ? 1 : 0);
})();
