// @ts-check
// Rebuilds the public records of one label from the private raw streams, with the parser as it is now.
// The raw streams are the ground truth of a run; the records are only a reading of them. If the parser
// changes, this brings every record up to date without running a single session again.
//
// Usage: node src/reparse.mjs --label main
// It needs runs_private/<label>/, so it only works on the machine that ran the test.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { parseRun, answerSources } from './parse.mjs';
import { loadOutage, applyOutage } from './outage.mjs';

/** @param {string} name @param {string} fallback @returns {string} */
function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const label = arg('label', 'main');
const recordsPath = path.join(ROOT, 'runs', label, 'records.jsonl');
const privateDir = path.join(ROOT, 'runs_private', label);
if (!fs.existsSync(recordsPath) || !fs.existsSync(privateDir)) {
  // a fresh copy of the repository has the records and no raw streams: there is nothing to do, and that is fine
  console.log('Nothing to reparse for label ' + label + ': records or raw streams are not on this machine.');
  process.exit(0);
}

/** @type {{ conditions: { id: string, server: string }[] }} */
const cFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'conditions', 'conditions.json'), 'utf8'));
const serverOf = (/** @type {string} */ id) => (cFile.conditions.find((c) => c.id === id) || { server: 'exa' }).server;

/** @type {Map<string, any>} */
const latest = new Map();
for (const line of fs.readFileSync(recordsPath, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const r = JSON.parse(line);
  latest.set(r.runId, r);
}

const outage = loadOutage();
let changed = 0;
let missing = 0;
/** @type {any[]} */
const out = [];
for (const old of latest.values()) {
  const file = path.join(privateDir, old.runId + (old.attempt > 1 ? '_try' + old.attempt : '') + '.jsonl');
  if (!fs.existsSync(file)) {
    missing++;
    out.push(old);
    continue;
  }
  const stream = fs.readFileSync(file, 'utf8');
  const parsed = parseRun(stream, { exaServer: serverOf(old.condition), stoppedEarly: Boolean(old.stoppedEarly) });
  const { answerUrls, ...publicPart } = parsed;
  const next = {
    runId: old.runId,
    attempt: old.attempt,
    at: old.at,
    ...(old.requestedModel ? { requestedModel: old.requestedModel } : {}),
    mode: old.mode,
    toolset: old.toolset || 'web',
    questionId: old.questionId,
    questionClass: old.questionClass,
    condition: old.condition,
    repeat: old.repeat,
    timedOut: old.timedOut,
    wallMs: old.wallMs,
    ...publicPart,
    answerUrlCount: answerUrls.length,
    answerSources: answerSources(stream),
  };
  const final = applyOutage(next, outage);
  if (JSON.stringify(final) !== JSON.stringify(old)) changed++;
  out.push(final);
}

out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
fs.copyFileSync(recordsPath, path.join(privateDir, 'records.before_reparse.jsonl'));
fs.writeFileSync(recordsPath, out.map((r) => JSON.stringify(r)).join('\n') + '\n');
const invalid = out.filter((r) => !r.valid).length;
console.log(label + ': ' + out.length + ' records, ' + changed + ' changed by the reparse, ' + missing + ' without a raw stream, ' + invalid + ' invalid.');
