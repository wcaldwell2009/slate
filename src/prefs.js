'use strict';
// The Settings page: the handful of things Slate remembers about how Will likes
// it — colour scheme, light or dark, how much background glow, spell check,
// which file type a hand-in defaults to, whether Ask Claude opens by itself,
// and whether Canvas is checked every hour.
//
// Stored in the settings table (the data folder, so every update keeps them)
// under a `pref:` prefix. A WHITELIST on purpose: the page can post anything,
// and only the keys below, with values that pass their check, are ever
// written. Anything else comes back in `ignored` and changes nothing.
//
// The one exception is `student_name` — the name that goes on handed-in
// papers. That setting already existed (the hand-in screen's heading editor
// writes it) and is kept under its old key so both places edit the same thing.

const fs = require('fs');
const path = require('path');
const { getSetting, setSetting } = require('./db');

// The colour schemes are whatever themes.json lists — the same file the
// Settings page draws its previews from — so a scheme can't be saved that the
// stylesheet doesn't have.
let schemeIds = null;
function schemes() {
  if (schemeIds) return schemeIds;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'themes.json'), 'utf8'));
    schemeIds = (j.schemes || []).map((s) => s && s.id).filter(Boolean);
  } catch { schemeIds = []; }
  if (!schemeIds.length) schemeIds = ['aurora'];
  return schemeIds;
}

const oneOf = (...list) => (v) => list.includes(v);
const isBool = (v) => v === true || v === false;

const PREFS = {
  scheme:        { def: 'aurora', ok: (v) => schemes().includes(v) },
  mode:          { def: 'dark',   ok: oneOf('dark', 'light', 'system') },
  glow:          { def: 'full',   ok: oneOf('full', 'soft', 'off') },
  spellcheck:    { def: true,     ok: isBool },
  chat_open:     { def: false,    ok: isBool },
  autosync:      { def: true,     ok: isBool },
  doc_format:    { def: 'docx',   ok: oneOf('docx', 'pdf', 'txt') },
  slides_format: { def: 'pptx',   ok: oneOf('pptx', 'html', 'txt') },
};

function read(key) {
  const spec = PREFS[key];
  if (!spec) return undefined;
  const raw = getSetting('pref:' + key);
  if (raw == null || raw === '') return spec.def;
  const v = typeof spec.def === 'boolean' ? raw === '1' : raw;
  return spec.ok(v) ? v : spec.def;
}

// The name a paper is signed with when nothing has been typed: the account
// name, same fallback the hand-in heading uses.
function defaultName() {
  try {
    const o = require('./users').owner();
    return (o && o.name) || '';
  } catch { return ''; }
}

function all() {
  const out = {};
  for (const k of Object.keys(PREFS)) out[k] = read(k);
  out.student_name = getSetting('student_name', '') || '';
  out.student_name_default = defaultName();
  return out;
}

function save(patch) {
  const ignored = [];
  for (const [k, v] of Object.entries(patch && typeof patch === 'object' ? patch : {})) {
    if (k === 'student_name') {
      setSetting('student_name', String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 80));
      continue;
    }
    const spec = PREFS[k];
    if (!spec || !spec.ok(v)) { ignored.push(k); continue; }
    setSetting('pref:' + k, typeof spec.def === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  const out = { ok: ignored.length === 0, prefs: all() };
  if (ignored.length) out.ignored = ignored;
  return out;
}

module.exports = { all, save, read, PREFS };
