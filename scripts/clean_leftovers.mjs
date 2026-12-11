#!/usr/bin/env node
// Every test session starts in a fresh scratch folder, and Claude Code keeps one empty folder for each of them
// in its own projects folder. After a few thousand runs that is a few thousand empty folders.
// This lists them, and removes them when asked.
//
// Usage: node scripts/clean_leftovers.mjs            says what it would remove
//        node scripts/clean_leftovers.mjs --delete   removes it
//
// It can only remove empty folders: it never deletes a file, and it stops at a folder that holds one.
// Do not run it while a test is running.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const act = process.argv.includes('--delete');
// A scratch folder is named agentpick-XXXXXX, and Claude Code names its own folder after the whole path.
const OURS = /-agentpick-[A-Za-z0-9_]{6}$/;
const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const workRoot = process.env.AGENTPICK_WORKROOT || (process.platform === 'win32' ? 'C:\\agentpick-work' : path.join(os.tmpdir(), 'agentpick-work'));

/** True when a folder holds no file at any depth. @param {string} dir @returns {boolean} */
function holdsNoFile(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) return false;
    if (!holdsNoFile(path.join(dir, e.name))) return false;
  }
  return true;
}

/** Removes a folder that holds only empty folders, from the inside out. rmdir refuses anything else. @param {string} dir */
function removeEmpty(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) removeEmpty(path.join(dir, e.name));
  fs.rmdirSync(dir);
}

let found = 0;
let kept = 0;
let removed = 0;
if (fs.existsSync(projects)) {
  for (const e of fs.readdirSync(projects, { withFileTypes: true })) {
    if (!e.isDirectory() || !OURS.test(e.name)) continue;
    const dir = path.join(projects, e.name);
    if (!holdsNoFile(dir)) {
      kept++;
      continue;
    }
    found++;
    if (act) {
      removeEmpty(dir);
      removed++;
    }
  }
}
console.log(found + ' empty folders left by test sessions in the Claude projects folder' + (kept ? ', ' + kept + ' more with the same kind of name hold a file and are left alone' : '') + '.');
if (fs.existsSync(workRoot) && holdsNoFile(workRoot)) {
  console.log('The scratch root of the test is empty: ' + workRoot);
  if (act) {
    removeEmpty(workRoot);
    console.log('Removed it.');
  }
}
console.log(act ? 'Removed ' + removed + ' folders.' : 'Nothing was removed. Run it again with --delete to remove them.');
