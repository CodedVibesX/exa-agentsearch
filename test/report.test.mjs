import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSummary, renderMarkdown } from '../src/report.mjs';
import { questionFile, meta, records, fullRuns, replicationRuns } from './fixtures/report.mjs';

const first = () => ({ records: records(), meta });

/** @param {any[]} rows @param {string} cond @param {string} [cls] */
const row = (rows, cond, cls) => rows.find((r) => r.condition === cond && (cls === undefined || r.class === cls));

test('buildSummary: counts equal a hand count', () => {
  const s = buildSummary(first(), null, null, questionFile);
  assert.equal(s.generatedAt, '2026-12-10T10:00:11.000Z');
  assert.equal(s.meta.runsValid, 12);
  assert.equal(s.meta.runsInvalid, 1);
  assert.equal(s.meta.runsPlanned, 12);
  assert.equal(s.meta.questionCount, 3);
  assert.equal(s.meta.repeats, 2);
  assert.equal(s.meta.model, 'test-model-1');
  assert.equal(s.meta.claudeCodeVersion, '9.9.9');
  assert.deepEqual(s.meta.exaTools, ['web_search_exa', 'web_fetch_exa']);
  assert.deepEqual(s.conditions.map((c) => c.id), ['shipped', 'when']);
  assert.deepEqual(s.classes.map((c) => c.label), ['Quick fact', 'Question with conditions', 'Find a list of companies']);

  const pick = (r) => [r.runs, r.none, r.builtin, r.exa, r.decided, r.exaShare];
  assert.deepEqual(pick(row(s.firstSearch.byCondition, 'shipped')), [6, 1, 2, 3, 5, 0.6]);
  assert.deepEqual(pick(row(s.firstSearch.byCondition, 'when')), [6, 1, 1, 4, 5, 0.8]);
  assert.deepEqual(pick(row(s.firstWeb.byCondition, 'shipped')), [6, 0, 3, 3, 6, 0.5]);
  assert.deepEqual(pick(row(s.firstWeb.byCondition, 'when')), [6, 1, 1, 4, 5, 0.8]);
  assert.equal(s.firstSearch.byConditionAndClass.length, 6);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'shipped', 'quick')), [2, 1, 1, 0, 1, 0]);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'shipped', 'find')), [2, 0, 0, 2, 2, 1]);
  assert.deepEqual(pick(row(s.firstSearch.byConditionAndClass, 'when', 'find')), [2, 1, 0, 1, 1, 1]);

  assert.deepEqual(s.payload.builtin, { calls: 3, medianChars: 200 });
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
  assert.equal(s.replication.model, 'test-model-2');
  assert.equal(s.replication.runsValid, 2);
  assert.equal(s.replication.runsInvalid, 1);
  const r = s.replication.firstSearch.byCondition[0];
  assert.deepEqual([r.runs, r.exa, r.builtin, r.exaShare], [2, 1, 1, 0.5]);
});

test('renderMarkdown: the counts are in the text, and the optional sections follow the summary', () => {
  const plain = renderMarkdown(buildSummary(first(), null, null, questionFile));
  assert.match(plain, /\| [^|]+ \| 6 \| 1 \| 2 \| 3 \| 60% \(3 of 5\) \|/);
  assert.match(plain, /\| [^|]+ \| 6 \| 1 \| 1 \| 4 \| 80% \(4 of 5\) \|/);
  assert.match(plain, /3 questions, 2 wordings, 2 repeats: 12 valid runs, 1 invalid\./);
  assert.match(plain, /\| Built in WebSearch \| 3 \| 200 \|/);
  assert.match(plain, /\| Exa search \| 7 \| 1000 \|/);
  assert.doesNotMatch(plain, /## Full sessions/);
  assert.doesNotMatch(plain, /## Second model/);

  const all = renderMarkdown(buildSummary(first(), fullRuns(), replicationRuns(), questionFile));
  assert.match(all, /## Full sessions/);
  assert.match(all, /\| Both \| 1 \|/);
  assert.match(all, /5 links\. Returned by the built in tools only: 2\. By Exa only: 1\. By both: 1\. By neither: 1\./);
  assert.match(all, /## Second model/);
  assert.match(all, /`test-model-2`: 2 valid runs\./);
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

test('buildArm: an extra arm gets the same counts, and tool search use only for the default tool set', async () => {
  const { buildArm } = await import('../src/report.mjs');
  const web = buildArm('setb', { records: records(), meta: { ...meta, toolset: 'web' } }, questionFile);
  assert.equal(web.label, 'setb');
  assert.equal(web.runsValid, 12);
  assert.equal(web.runsInvalid, 1);
  assert.equal(web.toolSearch, null);
  const pick = (r) => [r.runs, r.none, r.builtin, r.exa];
  assert.deepEqual(pick(row(web.firstSearch.byCondition, 'shipped')), [6, 1, 2, 3]);
  assert.deepEqual(pick(row(web.firstWeb.byCondition, 'when')), [6, 1, 1, 4]);

  const recs = records().filter((r) => r.valid).slice(0, 3);
  recs[0].calls = [{ tool: 'ToolSearch', query: 'select:WebSearch', side: 'other', kind: 'other' }];
  recs[1].calls = [{ tool: 'ToolSearch', query: 'select:mcp__exa__web_search_exa', side: 'other', kind: 'other' }];
  const def = buildArm('deferred', { records: recs, meta: { ...meta, toolset: 'default' } }, questionFile);
  assert.deepEqual(def.toolSearch, { runs: 3, withToolSearch: 2, firstRequest: { builtInByName: 1, both: 0, connectorByName: 1, byKeyword: 0 } });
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
