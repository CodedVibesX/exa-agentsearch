import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSummary, buildArm, renderMarkdown, renderReadmeBlock, renderReadmeCounts, withReadmeBlocks, allArms, ARM_TITLES } from '../src/report.mjs';
import { questionFile, meta, records, fullRuns, replicationRuns, deferredRuns } from './fixtures/report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GRID = JSON.parse(fs.readFileSync(path.join(ROOT, 'conditions', 'grid.json'), 'utf8'));
const KNOWN = JSON.parse(fs.readFileSync(path.join(ROOT, 'conditions', 'conditions.json'), 'utf8')).conditions;
const labelOf = (id) => KNOWN.find((c) => c.id === id).label;
const deferredArm = (o) => buildArm('deferred', deferredRuns(o), questionFile);

const first = () => ({ records: records(), meta });

/** @param {any[]} rows @param {string} cond @param {string} [cls] */
const row = (rows, cond, cls) => rows.find((r) => r.condition === cond && (cls === undefined || r.class === cls));

test('buildSummary: counts equal a hand count, with all four states', () => {
  const s = buildSummary(first(), null, null, questionFile);
  assert.equal(s.generatedAt, '2026-12-10T10:00:11.000Z');
  assert.equal(s.label, 'test');
  assert.equal(s.title, ARM_TITLES.main);
  assert.equal(s.meta.runsValid, 12);
  assert.equal(s.meta.runsInvalid, 1);
  assert.equal(s.meta.runsPlanned, 12);
  assert.equal(s.meta.totalRuns, 12);
  assert.equal(s.meta.questionCount, 3);
  assert.equal(s.meta.repeats, 2);
  assert.equal(s.meta.model, 'test-model-1');
  assert.equal(s.meta.claudeCodeVersion, '9.9.9');
  assert.deepEqual(s.meta.exaTools, ['web_search_exa', 'web_fetch_exa']);
  assert.deepEqual(s.conditions.map((c) => c.id), ['shipped', 'when']);
  assert.deepEqual(s.classes.map((c) => c.label), ['Quick fact', 'Question with conditions', 'Find a list of companies']);

  // [runs, none, builtin, both, exa, decided, exaAny, exaAnyPercent, exaAlonePercent]
  const pick = (r) => [r.runs, r.none, r.builtin, r.both, r.exa, r.decided, r.exaAny, r.exaAnyPercent, r.exaAlonePercent];
  assert.deepEqual(pick(row(s.firstSearch.byCondition, 'shipped')), [6, 1, 2, 1, 2, 5, 3, 60, 40]);
  assert.deepEqual(pick(row(s.firstSearch.byCondition, 'when')), [6, 1, 1, 1, 3, 5, 4, 80, 60]);
  assert.equal(row(s.firstSearch.byCondition, 'shipped').bothExaListedFirst, 1);
  assert.equal(row(s.firstSearch.byCondition, 'when').bothExaListedFirst, 0);
  assert.equal(row(s.firstSearch.byCondition, 'shipped').questionsDecided, 3);
  assert.deepEqual(pick(row(s.firstWeb.byCondition, 'shipped')), [6, 0, 3, 1, 2, 6, 3, 50, 33]);
  assert.deepEqual(pick(row(s.firstWeb.byCondition, 'when')), [6, 1, 1, 1, 3, 5, 4, 80, 60]);
  assert.equal(row(s.firstWeb.byCondition, 'shipped').bothExaListedFirst, undefined, 'the written first count belongs to search turns only');
  assert.equal(s.firstSearch.byConditionAndClass.length, 6);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'shipped', 'quick')), [2, 1, 1, 0, 0, 1, 0, 0, 0]);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'shipped', 'conditions')), [2, 0, 1, 1, 0, 2, 1, 50, 0]);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'shipped', 'find')), [2, 0, 0, 0, 2, 2, 2, 100, 100]);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'when', 'find')), [2, 1, 0, 0, 1, 1, 1, 100, 100]);

  // every row agrees with a count made here from the records
  const valid = records().filter((r) => r.valid);
  for (const r of s.firstSearch.byCondition) {
    const rs = valid.filter((x) => x.condition === r.condition);
    for (const state of ['exa', 'both', 'builtin', 'none']) assert.equal(r[state], rs.filter((x) => x.firstSearchSide === state).length, r.condition + ' ' + state);
    assert.equal(r.exaAny, r.exa + r.both);
    assert.equal(r.decided, r.runs - r.none);
  }

  assert.deepEqual(s.payload.builtin, { calls: 5, medianChars: 300 });
  assert.deepEqual(s.payload.exa, { calls: 7, medianChars: 1000 });

  const q1 = s.perQuestion.find((q) => q.id === 'q1');
  assert.deepEqual(q1.picks.shipped, [
    { repeat: 1, search: 'builtin', web: 'builtin', webKind: 'search' },
    { repeat: 2, search: 'none', web: 'builtin', webKind: 'fetch' },
  ]);
  assert.equal(s.full, null);
  assert.equal(s.replication, null);
});

test('buildSummary: full sessions and a second model', () => {
  const s = buildSummary(first(), fullRuns(), replicationRuns(), questionFile);
  assert.equal(s.full.runsValid, 3);
  assert.equal(s.full.runsInvalid, 1);
  assert.deepEqual(s.full.sidesUsed, { builtinOnly: 1, exaOnly: 0, both: 1, neither: 1 });
  assert.deepEqual(s.full.answerSources, { fromBuiltin: 2, fromExa: 1, fromBoth: 1, fromNeither: 1, total: 5 });
  assert.deepEqual(s.full.calls, { builtinSearch: 2, exaSearch: 2, builtinFetch: 1, exaFetch: 1 });
  assert.deepEqual(s.full.byClass.find((r) => r.class === 'conditions'), { class: 'conditions', runs: 1, medianCalls: 4, medianSeconds: 30, medianCostUsd: 0.05 });
  assert.deepEqual(s.full.sequences.map((r) => r.questionId), ['q1', 'q2', 'q3']);
  const fc = s.full.byCondition[0];
  assert.equal(fc.condition, 'shipped');
  assert.equal(fc.sessions, 3);
  assert.equal(fc.sessionsUsingExa, 1);
  assert.equal(fc.firstSearch.runs, 3);
  assert.equal(s.replication.model, 'test-model-2');
  assert.equal(s.replication.runsValid, 2);
  assert.equal(s.replication.runsInvalid, 1);
  const r = s.replication.firstSearch.byCondition[0];
  assert.deepEqual([r.runs, r.exa, r.builtin, r.both, r.exaAnyPercent], [2, 1, 1, 0, 50]);
  assert.equal(s.meta.totalRuns, 12 + 3 + 2);
});

test('summary.headline: the arm and rows named in conditions/grid.json', () => {
  assert.equal(GRID.headline.arm, 'deferred', 'this test is written for the deferred headline arm');
  const setb = buildArm('setb', { records: records(), meta: { ...meta, toolset: 'web' } }, questionFile);
  const s = buildSummary(first(), null, null, questionFile, [setb, deferredArm()]);
  assert.equal(s.headline.scope, 'arms.1');
  assert.equal(s.headline.title, ARM_TITLES.deferred);
  assert.equal(s.headline.toolset, 'default');
  // the first list of headline rows in which every wording has runs in this made up arm
  const wantIds = ['hosted', 'plugin', 'hostedline'];
  assert.ok(GRID.headline.candidates.some((l) => l.join() === wantIds.join()), 'the made up arm covers one of the listed headlines');
  assert.deepEqual(s.headline.rows.map((r) => r.condition), wantIds);
  const want = {
    hosted: { runs: 6, decided: 5, exaAny: 3, exa: 2, both: 1, builtin: 2, none: 1 },
    plugin: { runs: 6, decided: 5, exaAny: 4, exa: 3, both: 1, builtin: 1, none: 1 },
    hostedline: { runs: 3, decided: 2, exaAny: 2, exa: 1, both: 1, builtin: 0, none: 1 },
  };
  for (const r of s.headline.rows) {
    const { interval, agentRunFirst, ...counts } = r;
    assert.equal(agentRunFirst, 0);
    assert.deepEqual(counts, { condition: r.condition, label: labelOf(r.condition), ...want[r.condition] });
    assert.ok(Array.isArray(interval) && interval[0] <= r.exaAny / r.decided && interval[1] >= r.exaAny / r.decided, 'the interval holds the share');
  }
  assert.equal(s.meta.totalRuns, 12 + 12 + 15);
});

test('summary.headline: falls back when a headline row has no runs', () => {
  const s = buildSummary(first(), null, null, questionFile, [deferredArm({ withoutHostedline: true })]);
  assert.equal(s.headline.scope, 'arms.0');
  // no list of headline rows is complete in this arm, so the page leads with the rows that exist
  assert.ok(s.headline.rows.length > 0 && s.headline.rows.every((r) => r.runs > 0));
  assert.ok(!s.headline.rows.some((r) => r.condition === 'hostedline'));
  // without the headline arm, the main test leads, with the fallback rows it has
  const plain = buildSummary(first(), null, null, questionFile);
  assert.equal(plain.headline.scope, '');
  assert.equal(plain.headline.toolset, 'web');
  assert.deepEqual(plain.headline.rows.map((r) => [r.condition, r.exaAny, r.decided]), [['shipped', 3, 5]]);
});

test('summary.grid: present, with the texts read from their files', () => {
  const s = buildSummary(first(), null, null, questionFile);
  assert.ok(s.grid);
  assert.deepEqual(s.grid.places, GRID.places);
  assert.deepEqual(s.grid.cells, GRID.cells);
  assert.deepEqual(s.grid.texts.map((t) => t.id), GRID.texts.map((t) => t.id));
  for (const t of s.grid.texts) {
    assert.ok(t.text.length > 20, t.id);
    assert.equal(t.text, fs.readFileSync(path.join(ROOT, t.file), 'utf8').trim(), t.id);
  }
});

test('allArms: the main test, then the extra arms in their order, then the second model', () => {
  const setb = buildArm('setb', { records: records(), meta: { ...meta, toolset: 'web' } }, questionFile);
  const s = buildSummary(first(), null, replicationRuns(), questionFile, [setb, deferredArm()]);
  const list = allArms(s);
  assert.deepEqual(list.map((a) => a.key), ['test', 'setb', 'deferred', 'replication']);
  assert.equal(list[0].arm, s);
  assert.equal(list[3].arm, s.replication);
  assert.deepEqual(allArms(buildSummary(first(), null, null, questionFile)).map((a) => a.key), ['test']);
});

/** @param {string} text */
function noBlanks(text, what) {
  for (const bad of ['undefined', 'NaN', 'null']) assert.ok(!text.includes(bad), what + ' holds ' + bad);
}

/** @param {string} text checks every "k of n (p%)" in a text */
function percentsAgree(text) {
  const found = [...text.matchAll(/(\d+) of (\d+) \((\d+)%\)/g)];
  assert.ok(found.length > 0);
  for (const m of found) assert.equal(Number(m[3]), Math.round((100 * Number(m[1])) / Number(m[2])), m[0]);
  return found.length;
}

test('renderMarkdown: one table per arm, the counts in the text, no blanks', () => {
  const plain = renderMarkdown(buildSummary(first(), null, null, questionFile));
  assert.match(plain, /\| [^|]+ \| 6 \| 1 \| 2 \| 1 \| 2 \| 3 of 5 \(60%\) \| \d+ to \d+% \|/);
  assert.match(plain, /\| [^|]+ \| 6 \| 1 \| 1 \| 1 \| 3 \| 4 of 5 \(80%\) \| \d+ to \d+% \|/);
  assert.match(plain, /3 questions, 2 wordings, 2 repeats, model `test-model-1`: 12 valid runs, 1 invalid\./);
  assert.match(plain, /In the 2 runs where both were called at once, the Exa call was written first in 1\./);
  assert.match(plain, /Built in search: median 300 over 5 calls\. Exa search: median 1,000 over 7 calls\./);
  assert.match(plain, /^12 valid runs in all arms, 1 dropped\.$/m);
  assert.doesNotMatch(plain, /## Full sessions/);
  assert.doesNotMatch(plain, /## Second model/);
  noBlanks(plain, 'RESULTS.md');
  percentsAgree(plain);

  const setb = buildArm('setb', { records: records(), meta: { ...meta, toolset: 'web' } }, questionFile);
  const s = buildSummary(first(), fullRuns(), replicationRuns(), questionFile, [setb, deferredArm()]);
  const all = renderMarkdown(s);
  const head = '| What the agent was shown | Runs | No search call | Built in alone | Both at once | Exa alone | Exa in the first search turn | 95% interval |';
  assert.equal(all.split('\n').filter((l) => l === head).length, allArms(s).length);
  for (const a of allArms(s)) assert.ok(all.includes('## ' + a.title + '\n'), a.title);
  assert.match(all, /## Full sessions/);
  assert.match(all, /5 links in all\. Returned by the built in tools only: 2\. By Exa only: 1\. By both: 1\. By neither: 1\./);
  assert.match(all, /`test-model-2`: 2 valid runs, 1 invalid\./);
  assert.match(all, /## The same text in two places/);
  assert.match(all, /^44 valid runs in all arms, 4 dropped\.$/m);
  noBlanks(all, 'RESULTS.md with every arm');
  percentsAgree(all);
});

test('renderReadmeBlock: each headline count once in the bold first line, no blanks', () => {
  const setb = buildArm('setb', { records: records(), meta: { ...meta, toolset: 'web' } }, questionFile);
  const s = buildSummary(first(), fullRuns(), replicationRuns(), questionFile, [setb, deferredArm()]);
  const block = renderReadmeBlock(s);
  const lines = block.split('\n');
  assert.match(lines[0], /^\*\*.*\*\*$/);
  for (const r of s.headline.rows) {
    const said = r.label + ': ' + r.exaAny + ' of ' + r.decided;
    assert.equal(lines[0].split(said).length - 1, 1, said);
  }
  assert.equal([...lines[0].matchAll(/\d+ of \d+/g)].length, s.headline.rows.length);
  noBlanks(block, 'README block');
  assert.match(block, /^95% intervals \(/m);
  assert.match(block, /^!\[Three rows of tiles/m);
  const counts = renderReadmeCounts(s);
  assert.match(counts, /^44 runs on 2026-12-10 /);
  noBlanks(counts, 'README counts block');
  assert.match(counts, /^The same three texts in two places, word for word\./m);
  assert.match(counts, /^\| Arm \| Valid runs \| Dropped \| Refused after the pick \|$/m);
  const both = withReadmeBlocks('a\n<!-- results:start -->\nSTALE_TEXT\n<!-- results:end -->\nb\n<!-- counts:start -->\nSTALE_TEXT\n<!-- counts:end -->\nc\n', s);
  assert.ok(both.includes(block) && both.includes(counts) && !both.includes('STALE_TEXT'));
  assert.ok(both.startsWith('a\n') && both.endsWith('c\n'));

  const plain = renderReadmeBlock(buildSummary(first(), null, null, questionFile));
  assert.match(plain.split('\n')[0], /: 3 of 5\.\*\*$/);
  noBlanks(plain, 'README block of the main test alone');
});

/**
 * Reader facing text with code spans, URLs and table rules taken out.
 * @param {string} md
 */
function prose(md) {
  return md
    .split('\n')
    .filter((line) => !/^\|[-:|\s]+\|$/.test(line))
    .join('\n')
    .replace(/`[^`]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');
}

/** @param {string} text @returns {string[]} */
function dashesIn(text) {
  const found = [];
  if (/[–—]/.test(text)) found.push('em or en dash');
  for (const m of text.matchAll(/\p{L}-\p{L}/gu)) found.push(m[0]);
  return found;
}

test('dash check: the helper finds what it should', () => {
  assert.deepEqual(dashesIn(prose('a well-known thing')), ['l-k']);
  assert.deepEqual(dashesIn(prose('one — two')), ['em or en dash']);
  assert.deepEqual(dashesIn(prose('model `a-b` and https://x.example/a-b\n|---|---:|')), []);
});

test('renderMarkdown: no em dash, no en dash and no hyphen between words in the authored copy', () => {
  // The values a run supplies are kept neutral here; the next test covers the real server label.
  const s = buildSummary(first(), fullRuns(), replicationRuns(), questionFile);
  s.meta.exaMcpServer = 'the official Exa MCP server 3.5.1';
  assert.deepEqual(dashesIn(prose(renderMarkdown(s))), []);
});

test(
  'renderMarkdown: the Exa server label from meta is shown as code, so its package name does not read as a hyphenated word',
  () => {
    const md = renderMarkdown(buildSummary(first(), null, null, questionFile));
    assert.deepEqual(dashesIn(prose(md)), []);
  },
);

test('buildArm: an extra arm gets the same counts, and tool search use only for the default tool set', () => {
  const web = buildArm('setb', { records: records(), meta: { ...meta, toolset: 'web' } }, questionFile);
  assert.equal(web.label, 'setb');
  assert.equal(web.runsValid, 12);
  assert.equal(web.runsInvalid, 1);
  assert.equal(web.toolSearch, null);
  const pick = (r) => [r.runs, r.none, r.builtin, r.both, r.exa];
  assert.deepEqual(pick(row(web.firstSearch.byCondition, 'shipped')), [6, 1, 2, 1, 2]);
  assert.deepEqual(pick(row(web.firstWeb.byCondition, 'when')), [6, 1, 1, 1, 3]);

  const recs = records().filter((r) => r.valid).slice(0, 3);
  recs[0].calls = [{ tool: 'ToolSearch', query: 'select:WebSearch', side: 'other', kind: 'other' }];
  recs[1].calls = [{ tool: 'ToolSearch', query: 'select:mcp__exa__web_search_exa', side: 'other', kind: 'other' }];
  const def = buildArm('deferred', { records: recs, meta: { ...meta, toolset: 'default' } }, questionFile);
  assert.deepEqual(def.toolSearch, { runs: 3, withToolSearch: 2, firstRequest: { builtInByName: 1, both: 0, connectorByName: 1, otherByName: 0, byKeyword: 0 } });
});

test('the README states the real number of different questions', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const texts = new Set();
  let perSet = 0;
  for (const f of ['questions/questions.json', 'questions/questions_b.json']) {
    const qs = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).questions;
    perSet = qs.length;
    for (const q of qs) texts.add(q.text.trim());
  }
  for (const f of ['README.md', 'METHOD.md']) {
    const file = path.join(root, f);
    if (!fs.existsSync(file)) continue;
    const m = fs.readFileSync(file, 'utf8').match(/(\d+) different questions/);
    assert.ok(m, f + ' should state the number of different questions');
    assert.equal(Number(m[1]), texts.size, f);
  }
  assert.equal(perSet, 24);
});
