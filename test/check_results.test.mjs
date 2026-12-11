// Runs scripts/check_results.mjs on a throwaway copy of the repo with synthetic records, so it never touches runs/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { meta, records, deferredRuns } from './fixtures/report.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';

/** @param {string} script @param {string[]} args */
function run(script, args = []) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

const check = () => run('scripts/check_results.mjs', ['--first', 'synthetic']);
/** @param {string} rel @param {(s: string) => string} change */
function edit(rel, change) {
  const file = path.join(dir, rel);
  const before = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, change(before));
  return () => fs.writeFileSync(file, before);
}

before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentpick-check-'));
  // the report reads conditions/grid.json, conditions/conditions.json and the texts the grid names
  for (const sub of ['src', 'scripts', 'questions', 'conditions']) fs.cpSync(path.join(REPO, sub), path.join(dir, sub), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'package.json'), path.join(dir, 'package.json'));
  const runs = path.join(dir, 'runs', 'synthetic');
  fs.mkdirSync(runs, { recursive: true });
  fs.writeFileSync(path.join(runs, 'records.jsonl'), records().map((r) => JSON.stringify(r)).join('\n') + '\n');
  fs.writeFileSync(path.join(runs, 'meta.json'), JSON.stringify({ ...meta, label: 'synthetic' }, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'README.md'), '# made up\n\n<!-- results:start -->\n<!-- results:end -->\n\nText between the blocks.\n\n<!-- counts:start -->\n<!-- counts:end -->\n\nText after the blocks.\n');
  const made = run('src/report.mjs', ['--first', 'synthetic']);
  assert.equal(made.code, 0, made.out);
});

after(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('check-results passes when the published files rebuild from the records', () => {
  const r = check();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /check-results OK/);
});

test('check-results fails when a published file was edited by hand', () => {
  for (const rel of ['RESULTS.md', 'results/summary.json', 'docs/data.json']) {
    const restore = edit(rel, (s) => s.replace(/12/, '13'));
    const r = check();
    restore();
    assert.equal(r.code, 1, rel);
    assert.match(r.out, new RegExp(rel.replace('.', '\\.') + ' does not match'));
  }
  assert.equal(check().code, 0);
});

test('check-results fails when a number in the README block was edited by hand, or the block is gone', () => {
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  assert.match(readme, /<!-- results:start -->\n\*\*[^\n]*\*\*\n\n!\[[^\]]*\]\(docs\/card\.png\)\n\n/);
  assert.match(readme, /<!-- counts:start -->\n\d+ runs between /);
  // the bold first line, the count of runs, a table cell, and a count in a later line
  const edits = [/(\*\*Runs in which[^*]*: )(\d+)( of \d+)/, /(<!-- counts:start -->\n)(\d+)( runs between )/, /(\| )(\d+)( of \d+, \d+ alone \|)/, /(<!-- counts:start -->[\s\S]*?a median of )(\d+)( characters)/];
  for (const digit of edits) {
    assert.match(readme, digit);
    const restore = edit('README.md', (s) => s.replace(digit, (_m, a, k, c) => a + (Number(k) + 1) + c));
    const r = check();
    restore();
    assert.equal(r.code, 1, String(digit));
    assert.match(r.out, /results block in README\.md does not match/);
  }

  let restore = edit('README.md', (s) => s.replace('<!-- results:start -->', ''));
  let r = check();
  restore();
  assert.equal(r.code, 1);
  assert.match(r.out, /no generated results block/);

  restore = edit('README.md', (s) => s + '\nA line outside the block may change freely.\n');
  r = check();
  restore();
  assert.equal(r.code, 0, r.out);
  assert.equal(check().code, 0);
});

test('check-results fails when the share card shows other rows or numbers than the headline', () => {
  // a headline arm, so the headline has three rows
  const arm = path.join(dir, 'runs', 'deferred');
  const runs = deferredRuns();
  fs.mkdirSync(arm, { recursive: true });
  fs.writeFileSync(path.join(arm, 'records.jsonl'), runs.records.map((r) => JSON.stringify(r)).join('\n') + '\n');
  fs.writeFileSync(path.join(arm, 'meta.json'), JSON.stringify(runs.meta) + '\n');
  const png = path.join(dir, 'docs', 'card.png');
  const json = path.join(dir, 'docs', 'card.json');
  try {
    assert.equal(run('src/report.mjs', ['--first', 'synthetic']).code, 0);
    assert.equal(check().code, 0);
    const summary = JSON.parse(fs.readFileSync(path.join(dir, 'results', 'summary.json'), 'utf8'));
    const rows = summary.headline.rows;
    assert.equal(rows.length, 3);
    assert.equal(summary.headline.scope, 'arms.0');
    const shows = rows.map((/** @type {any} */ r) => ({ condition: r.condition, exaAny: r.exaAny, decided: r.decided }));
    /** @param {any[]} list */
    const card = (list) => fs.writeFileSync(json, JSON.stringify({ scope: summary.headline.scope, shows: list }) + '\n');

    fs.writeFileSync(png, 'not a real picture');
    let r = check();
    assert.equal(r.code, 1, 'a picture with no card file');
    assert.match(r.out, /card\.png has no readable docs\/card\.json/);

    card(shows);
    r = check();
    assert.equal(r.code, 0, r.out);

    const bad = {
      'wrong count': shows.map((x, i) => (i === 1 ? { ...x, exaAny: x.exaAny + 1 } : x)),
      'wrong total': shows.map((x, i) => (i === 2 ? { ...x, decided: x.decided + 1 } : x)),
      'wrong order': [shows[1], shows[0], shows[2]],
      'one row too few': shows.slice(0, 2),
      'one row too many': [...shows, shows[0]],
      'the old shape': shows.map((x) => ({ condition: x.condition, exa: x.exaAny, decided: x.decided })),
    };
    for (const [name, list] of Object.entries(bad)) {
      card(list);
      r = check();
      assert.equal(r.code, 1, name);
      assert.match(r.out, /share card docs\/card\.png shows/, name);
    }
    // a card file but no picture is not checked
    fs.rmSync(png);
    card(bad['wrong count']);
    assert.equal(check().code, 0);
  } finally {
    fs.rmSync(png, { force: true });
    fs.rmSync(json, { force: true });
    fs.rmSync(arm, { recursive: true, force: true });
  }
  assert.equal(run('src/report.mjs', ['--first', 'synthetic']).code, 0);
  assert.equal(check().code, 0);
});

test('check-results fails when a record changed but the published files did not', () => {
  const restore = edit('runs/synthetic/records.jsonl', (s) => s.replace('"firstSearchSide":"builtin"', '"firstSearchSide":"exa"'));
  const r = check();
  restore();
  assert.equal(r.code, 1);
  assert.match(r.out, /does not match/);
});

test('check-results fails when a record holds a field that looks like tool result text', () => {
  for (const key of ['content', 'text', 'snippet', 'title', 'highlights', 'answer']) {
    const restore = edit('runs/synthetic/records.jsonl', (s) => s.replace('"isError":false}', `"isError":false,"${key}":"made up"}`));
    const r = check();
    restore();
    assert.equal(r.code, 1, key);
    assert.match(r.out, new RegExp(`"\\$\\.calls\\[\\d\\]\\.${key}" looks like tool result text`));
  }
});

test('check-results includes an extra arm when its folder exists', () => {
  const arm = path.join(dir, 'runs', 'setb');
  fs.mkdirSync(arm, { recursive: true });
  fs.writeFileSync(path.join(arm, 'records.jsonl'), records().map((r) => JSON.stringify(r)).join('\n') + '\n');
  fs.writeFileSync(path.join(arm, 'meta.json'), JSON.stringify({ ...meta, label: 'setb' }) + '\n');
  const stale = check();
  assert.equal(stale.code, 1, 'published files built without the arm are stale');
  assert.equal(run('src/report.mjs', ['--first', 'synthetic']).code, 0);
  const ok = check();
  assert.equal(ok.code, 0, ok.out);
  fs.rmSync(arm, { recursive: true, force: true });
  assert.equal(run('src/report.mjs', ['--first', 'synthetic']).code, 0);
  assert.equal(check().code, 0);
});

test('check-results fails on an Exa key or the private folder name in committed data', () => {
  const uuid = '0123abcd-4567-89ef-0123-456789abcdef';
  const cases = [
    ['runs/synthetic/notes.txt', `EXA_API_KEY=${uuid}`, /looks like an Exa API key/],
    ['results/extra.json', `{"k":"${uuid}", "name":"EXA_API_KEY"}`, /looks like an Exa API key/],
    ['runs/synthetic/notes.txt', 'see runs_private/stream.jsonl', /mentions runs_private/],
  ];
  for (const [rel, body, msg] of cases) {
    const file = path.join(dir, rel);
    fs.writeFileSync(file, body);
    const r = check();
    fs.rmSync(file);
    assert.equal(r.code, 1, rel);
    assert.match(r.out, msg);
  }
  // a UUID on its own, with no key name near it, is not flagged
  fs.writeFileSync(path.join(dir, 'runs/synthetic/notes.txt'), `run ${uuid}`);
  const ok = check();
  fs.rmSync(path.join(dir, 'runs/synthetic/notes.txt'));
  assert.equal(ok.code, 0, ok.out);
});
