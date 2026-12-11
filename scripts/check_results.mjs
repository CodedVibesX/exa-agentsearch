// @ts-check
// Reproducibility check: rebuilds every published number from the committed run records, in memory, and fails
// when results/summary.json, docs/data.json, RESULTS.md, the results block of README.md or the numbers on the share card
// differ from what the records give.
// It also fails when a committed file holds tool result text, an Exa key or a pointer to the private raw streams.
// Usage: node scripts/check_results.mjs [--first main] [--full full] [--replication opus] [--arms setb,deferred,deferredb] [--alone]
// The labels and their defaults are the same as in src/report.mjs; a label whose folder does not exist is skipped.
// When --first is not given, runs/main is used if it exists, otherwise runs/pilot.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/env.mjs';
import { loadRuns, buildArm, buildSummary, renderMarkdown, withReadmeBlocks } from '../src/report.mjs';

/** @type {string[]} */
const problems = [];

/** @param {string} name @returns {string | null} */
function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

/** @param {string} label @returns {boolean} */
const labelExists = (label) => fs.existsSync(path.join(ROOT, 'runs', label, 'records.jsonl'));

/** @param {string} rel @returns {string | null} */
function readText(rel) {
  const file = path.join(ROOT, rel);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
}

// 1. Rebuild the published files from the records.
const firstLabel = arg('first') || (labelExists('main') ? 'main' : 'pilot');
const fullLabel = arg('full') || 'full';
const replicationLabel = arg('replication') || 'opus';
const first = loadRuns(firstLabel);
if (!first) {
  problems.push('No records found in runs/' + firstLabel + '/records.jsonl.');
} else {
  const alone = process.argv.includes('--alone');
  const full = !alone && labelExists(fullLabel) ? loadRuns(fullLabel) : null;
  const replication = !alone && labelExists(replicationLabel) ? loadRuns(replicationLabel) : null;
  const questionFile = JSON.parse(fs.readFileSync(path.resolve(ROOT, first.meta.questionsFile || 'questions/questions.json'), 'utf8'));
  /** @type {any[]} */
  const arms = [];
  for (const label of alone ? [] : (arg('arms') || 'setb,deferred,deferredb').split(',').filter(Boolean)) {
    const runs = labelExists(label) ? loadRuns(label) : null;
    if (!runs) continue;
    const qf = JSON.parse(fs.readFileSync(path.resolve(ROOT, runs.meta.questionsFile || 'questions/questions.json'), 'utf8'));
    arms.push(buildArm(label, runs, qf));
  }
  const summary = buildSummary(first, full, replication, questionFile, arms);
  const expected = {
    'results/summary.json': JSON.stringify(summary, null, 2) + '\n',
    'docs/data.json': JSON.stringify(summary) + '\n',
    'RESULTS.md': renderMarkdown(summary),
  };
  for (const [rel, want] of Object.entries(expected)) {
    const have = readText(rel);
    if (have === null) problems.push(rel + ' is missing. Run: npm run report -- --first ' + firstLabel);
    else if (have !== want) {
      const a = have.split('\n');
      const b = want.split('\n');
      let line = 0;
      while (line < Math.max(a.length, b.length) && a[line] === b[line]) line++;
      problems.push(rel + ' does not match what the records in runs/' + firstLabel + ' give (first difference at line ' + (line + 1) + '). Run: npm run report -- --first ' + firstLabel);
    }
  }
  // The numbers in the README sit in a generated block: it must be the block these records give.
  const readme = readText('README.md');
  if (readme === null) problems.push('README.md is missing.');
  else if (!readme.includes('<!-- results:start -->') || !readme.includes('<!-- results:end -->')) problems.push('README.md has no generated results block (the two results markers).');
  else if (withReadmeBlocks(readme, summary) !== readme) problems.push('The results block in README.md does not match what the records give. Run: npm run report -- --first ' + firstLabel);
  // The share card is a picture. docs/card.json records the numbers it shows, so an old picture is caught.
  if (fs.existsSync(path.join(ROOT, 'docs', 'card.png'))) {
    const card = readText('docs/card.json');
    /** @type {any[]} */
    let shows = [];
    try {
      shows = card === null ? [] : JSON.parse(card).shows || [];
    } catch {
      shows = [];
    }
    if (shows.length === 0) problems.push('docs/card.png has no readable docs/card.json beside it. Run: node tools/make_card.mjs');
    // The card shows the rows that lead the report (summary.headline): the same wordings, in the same order, with the same counts.
    const want = summary.headline ? summary.headline.rows : [];
    if (shows.length > 0 && shows.length !== want.length) problems.push('The share card docs/card.png shows ' + shows.length + ' rows, and the report leads with ' + want.length + '. Run: node tools/make_card.mjs');
    shows.forEach((x, i) => {
      const r = want[i];
      if (!r || r.condition !== x.condition || r.exaAny !== x.exaAny || r.decided !== x.decided) problems.push('The share card docs/card.png shows ' + x.exaAny + ' of ' + x.decided + ' for ' + x.condition + ', and the records give ' + (r ? r.exaAny + ' of ' + r.decided + ' for ' + r.condition : 'no such row') + '. Run: node tools/make_card.mjs');
    });
  }
}

// 2. Nothing a search tool returned, no key and no private path in committed data.
const FORBIDDEN_KEYS = new Set(['content', 'text', 'snippet', 'title', 'highlights', 'answer']);
// a 36 character lowercase hex UUID within 40 characters of the word EXA_API_KEY, on either side
const UUID = '\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b';
const KEY_PATTERN = new RegExp('EXA_API_KEY[\\s\\S]{0,40}?' + UUID + '|' + UUID + '[\\s\\S]{0,40}?EXA_API_KEY');

/** @param {any} value @param {string} where @param {string} trail */
function findForbiddenKeys(value, where, trail) {
  if (Array.isArray(value)) value.forEach((v, i) => findForbiddenKeys(v, where, trail + '[' + i + ']'));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) problems.push(where + ': field "' + trail + '.' + k + '" looks like tool result text; records keep only names, turns, sizes, timing and cost.');
      // no text that the agent sent to a web tool is kept, only its length
      if (k === 'query' && typeof v === 'string' && v !== '' && (value.side === 'builtin' || value.side === 'exa')) problems.push(where + ': a call to a web tool holds query text at "' + trail + '.query"; only its length may be kept.');
      findForbiddenKeys(v, where, trail + '.' + k);
    }
  }
}

/** @param {string} dir @returns {string[]} */
function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesUnder(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

const runFiles = filesUnder(path.join(ROOT, 'runs'));
for (const file of runFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.jsonl')) {
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      try {
        findForbiddenKeys(JSON.parse(line), rel + ' line ' + (i + 1), '$');
      } catch {
        problems.push(rel + ' line ' + (i + 1) + ' is not valid JSON.');
      }
    });
  } else if (file.endsWith('.json')) {
    try {
      findForbiddenKeys(JSON.parse(text), rel, '$');
    } catch {
      problems.push(rel + ' is not valid JSON.');
    }
  }
}

const scanned = [...runFiles, ...filesUnder(path.join(ROOT, 'results')), path.join(ROOT, 'docs', 'data.json')];
for (const file of scanned) {
  if (!fs.existsSync(file)) continue;
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  if (KEY_PATTERN.test(text)) problems.push(rel + ' contains something that looks like an Exa API key.');
  if (text.includes('runs_private')) problems.push(rel + ' mentions runs_private, the folder of raw streams that is never published.');
}

if (problems.length) {
  console.error('check-results FAILED:');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('check-results OK: the published files rebuild byte for byte from runs/' + firstLabel + ', and no committed data file holds result text, a key or a private path.');
