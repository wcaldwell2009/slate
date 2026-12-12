'use strict';

// Finds Claude Code when Slate was started with a bare PATH.
//
// The Desktop icon (tools/mac-launcher) starts Slate from Finder, and Finder's
// PATH is just /usr/bin:/bin:/usr/sbin:/sbin. Claude Code installs `claude`
// into ~/.local/bin, so every hidden `claude -p` Slate starts — Ask Claude, the
// Instructions checklist, the slide outline, Get unstuck, notes — failed with
// ENOENT whenever Slate was opened from the icon. Putting the folder that holds
// `claude` onto PATH once, at start-up, fixes every one of those spawns at once
// (they all inherit process.env).
//
// The folder goes on the END of PATH, so a `claude` that is already reachable
// still wins. Nothing is added unless a `claude` file is actually there.

const fs = require('fs');
const os = require('os');
const path = require('path');

// Where Claude Code's installers put it, most likely first.
function claudeDirs(home = os.homedir(), execPath = process.execPath) {
  return [
    path.join(home, '.local', 'bin'),   // the native installer (Will's Mac)
    path.join(home, '.claude', 'local'), // the older "local" install
    path.dirname(execPath),             // npm -g puts it beside node
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
}

const NAMES = ['claude', 'claude.cmd', 'claude.exe'];

// Returns the folder it added, or null when nothing needed doing.
function addClaudeToPath(env = process.env, { home, execPath, exists = fs.existsSync } = {}) {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const have = String(env[key] || '').split(path.delimiter).filter(Boolean);
  if (have.some((dir) => NAMES.some((n) => exists(path.join(dir, n))))) return null; // already reachable
  for (const dir of claudeDirs(home, execPath)) {
    if (NAMES.some((n) => exists(path.join(dir, n)))) {
      env[key] = have.concat(dir).join(path.delimiter);
      return dir;
    }
  }
  return null;
}

module.exports = { addClaudeToPath, claudeDirs };
