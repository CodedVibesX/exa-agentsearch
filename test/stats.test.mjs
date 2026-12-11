import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilson, seeded, questionBootstrap, median, round, countPicks } from '../src/stats.mjs';

/** @param {[number, number]} got @param {[number, number]} want */
function near(got, want, tol = 5e-4) {
  assert.ok(Math.abs(got[0] - want[0]) < tol && Math.abs(got[1] - want[1]) < tol, `got [${got}] want [${want}]`);
}

test('wilson: known 95 percent intervals', () => {
  near(wilson(0, 10), [0, 0.2775]);
  near(wilson(5, 10), [0.2366, 0.7634]);
  near(wilson(10, 10), [0.7225, 1]);
  near(wilson(1, 1), [0.2065, 1]);
  near(wilson(3, 20), [0.0524, 0.3604]);
  assert.deepEqual(wilson(0, 0), [0, 1]);
});

test('seeded: same seed gives the same numbers, in [0, 1)', () => {
  const a = seeded(42);
  const b = seeded(42);
  const c = seeded(43);
  const xs = Array.from({ length: 50 }, () => a());
  const ys = Array.from({ length: 50 }, () => b());
  const zs = Array.from({ length: 50 }, () => c());
  assert.deepEqual(xs, ys);
  assert.notDeepEqual(xs, zs);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.ok(new Set(xs).size > 45, 'numbers vary');
});

test('questionBootstrap: repeatable, zero width when questions agree, null when empty', () => {
  const input = [{ k: 0, n: 2 }, { k: 1, n: 2 }, { k: 2, n: 2 }, { k: 2, n: 3 }, { k: 0, n: 1 }];
  const a = questionBootstrap(input);
  const b = questionBootstrap(input);
  assert.deepEqual(a, b);
  assert.ok(a && a[0] <= a[1] && a[0] >= 0 && a[1] <= 1);
  assert.ok(a && a[0] < 5 / 10 && a[1] > 5 / 10, 'the interval holds the overall share');
  assert.deepEqual(questionBootstrap([{ k: 1, n: 2 }, { k: 1, n: 2 }, { k: 1, n: 2 }]), [0.5, 0.5]);
  assert.equal(questionBootstrap([]), null);
  assert.equal(questionBootstrap([{ k: 0, n: 0 }]), null);
  assert.deepEqual(questionBootstrap([{ k: 0, n: 1 }, { k: 1, n: 1 }]), [0, 1]);
});

test('questionBootstrap: the 2.5th and 97.5th percentiles on a known case', () => {
  // 40 questions, half always Exa first, half never: the resampled share is Binomial(40, 0.5) / 40,
  // whose 2.5th and 97.5th percentiles are 14/40 and 26/40. A 5th to 95th interval would be 15/40 to 25/40.
  const q = [...Array(20).fill({ k: 1, n: 1 }), ...Array(20).fill({ k: 0, n: 1 })];
  for (const seed of [20261210, 1, 7]) assert.deepEqual(questionBootstrap(q, 4000, seed), [0.35, 0.65]);
});

test('median and round', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([5, NaN, 1, Infinity]), 3);
  assert.equal(median([10, 9, 1]), 9, 'sorts by number, not as text');
  assert.equal(round(0.12345), 0.123);
  assert.equal(round(2.25, 1), 2.3);
});

test('countPicks: a hand counted table', () => {
  const recs = [
    { questionId: 'q1', firstSearchSide: 'exa', firstWebSide: 'builtin' },
    { questionId: 'q1', firstSearchSide: 'builtin', firstWebSide: 'builtin' },
    { questionId: 'q2', firstSearchSide: 'exa', firstWebSide: 'exa' },
    { questionId: 'q2', firstSearchSide: 'none', firstWebSide: 'none' },
    { questionId: 'q3', firstSearchSide: 'none', firstWebSide: 'exa' },
  ];
  const s = countPicks(recs, 'firstSearchSide');
  assert.equal(s.runs, 5);
  assert.equal(s.decided, 3);
  assert.equal(s.exa, 2);
  assert.equal(s.builtin, 1);
  assert.equal(s.none, 2);
  assert.equal(s.exaShare, 0.667);
  assert.equal(s.questionsDecided, 2);
  const w = wilson(2, 3);
  assert.deepEqual(s.intervalWilson, [round(w[0]), round(w[1])]);
  assert.ok(s.intervalByQuestion && s.intervalByQuestion[0] <= 0.667 && s.intervalByQuestion[1] >= 0.667);

  const web = countPicks(recs, 'firstWebSide');
  assert.deepEqual([web.exa, web.builtin, web.none, web.decided, web.questionsDecided], [2, 2, 1, 4, 3]);
  assert.equal(web.exaShare, 0.5);

  const empty = countPicks([], 'firstSearchSide');
  assert.deepEqual(empty, { runs: 0, decided: 0, exa: 0, builtin: 0, none: 0, exaShare: null, intervalByQuestion: null, intervalMethod: null, intervalWilson: null, questionsDecided: 0 });
});

test('countPicks: an interval of zero width is never shown when every question agrees', () => {
  /** @type {any[]} */
  const never = [];
  for (let q = 1; q <= 22; q++) for (let r = 1; r <= 3; r++) never.push({ questionId: 'q' + q, firstSearchSide: 'builtin' });
  const a = countPicks(never, 'firstSearchSide');
  assert.deepEqual([a.exa, a.decided, a.questionsDecided], [0, 66, 22]);
  assert.equal(a.intervalMethod, 'each question counted once');
  const w0 = wilson(0, 22);
  assert.deepEqual(a.intervalByQuestion, [round(w0[0]), round(w0[1])]);
  assert.ok(a.intervalByQuestion[1] > 0.14 && a.intervalByQuestion[1] < 0.16);

  const always = never.map((r) => ({ ...r, firstSearchSide: 'exa' }));
  const b = countPicks(always, 'firstSearchSide');
  const w1 = wilson(22, 22);
  assert.deepEqual(b.intervalByQuestion, [round(w1[0]), round(w1[1])]);
  assert.ok(b.intervalByQuestion[0] < 0.86 && b.intervalByQuestion[1] === 1);

  const mixed = never.map((r, i) => (i < 3 ? { ...r, firstSearchSide: 'exa' } : r));
  const c = countPicks(mixed, 'firstSearchSide');
  assert.equal(c.intervalMethod, 'questions resampled');
  assert.ok(c.intervalByQuestion[0] === 0 && c.intervalByQuestion[1] > 0);
});
