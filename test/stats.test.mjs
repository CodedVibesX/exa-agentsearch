import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as stats from '../src/stats.mjs';
import { wilson, intervalByQuestion, percent, median, round, countPicks } from '../src/stats.mjs';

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

test('the bootstrap is gone', () => {
  assert.equal('seeded' in stats, false);
  assert.equal('questionBootstrap' in stats, false);
});

test('intervalByQuestion: wilson on the share times the number of questions, rounded; null without questions', () => {
  const w = wilson((3 / 66) * 22, 22);
  assert.deepEqual(intervalByQuestion(3 / 66, 22), [round(w[0], 5), round(w[1], 5)]);
  assert.equal(intervalByQuestion(0.5, 0), null);
  assert.equal(intervalByQuestion(0.5, -1), null);
  assert.equal(intervalByQuestion(NaN, 10), null);
});

test('intervalByQuestion: for a fixed number of questions the bounds never go down when the share goes up', () => {
  /** @type {[number, number][]} */
  const ivs = [0, 1, 2, 3].map((k) => /** @type {[number, number]} */ (intervalByQuestion(k / 66, 22)));
  for (let i = 1; i < ivs.length; i++) {
    assert.ok(ivs[i][1] >= ivs[i - 1][1], `upper bound of ${i} of 66 (${ivs[i][1]}) is below ${i - 1} of 66 (${ivs[i - 1][1]})`);
    assert.ok(ivs[i][0] >= ivs[i - 1][0], `lower bound of ${i} of 66`);
  }
  assert.equal(ivs[0][0], 0);
  const zero = /** @type {[number, number]} */ (intervalByQuestion(0 / 66, 23));
  const one = /** @type {[number, number]} */ (intervalByQuestion(1 / 68, 23));
  assert.ok(one[1] >= zero[1], `1 of 68 (${one[1]}) must not have a lower upper bound than 0 of 66 (${zero[1]})`);
  // a fine sweep of shares, on a few question counts
  for (const q of [1, 5, 22, 23, 48]) {
    let prev = -1;
    for (let i = 0; i <= 200; i++) {
      const hi = /** @type {[number, number]} */ (intervalByQuestion(i / 200, q))[1];
      assert.ok(hi >= prev, `q ${q}, share ${i / 200}`);
      prev = hi;
    }
  }
});

test('percent: a whole percent, rounded once from the two counts', () => {
  assert.equal(percent(3, 55), 5);
  assert.equal(percent(1, 68), 1);
  assert.equal(percent(1, 67), 1);
  assert.equal(percent(1, 200), 1, 'half rounds up');
  assert.equal(percent(31, 68), 46);
  assert.equal(percent(0, 10), 0);
  assert.equal(percent(1, 0), null);
  for (let n = 1; n <= 80; n++) for (let k = 0; k <= n; k++) assert.equal(percent(k, n), Math.round((100 * k) / n));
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

test('countPicks: a hand counted table with all four states', () => {
  const recs = [
    { questionId: 'q1', firstSearchSide: 'exa', firstWebSide: 'builtin' },
    { questionId: 'q1', firstSearchSide: 'builtin', firstWebSide: 'builtin' },
    { questionId: 'q2', firstSearchSide: 'both', firstWebSide: 'both' },
    { questionId: 'q2', firstSearchSide: 'none', firstWebSide: 'none' },
    { questionId: 'q3', firstSearchSide: 'none', firstWebSide: 'exa' },
    { questionId: 'q4', firstSearchSide: 'both', firstWebSide: 'exa' },
    { questionId: 'q4', firstSearchSide: 'exa', firstWebSide: 'exa' },
  ];
  const s = countPicks(recs, 'firstSearchSide');
  assert.deepEqual([s.runs, s.exa, s.both, s.builtin, s.none, s.decided, s.exaAny], [7, 2, 2, 1, 2, 5, 4]);
  assert.equal(s.exaAny, s.exa + s.both);
  assert.equal(s.decided, s.runs - s.none);
  assert.equal(s.exaAnyPercent, 80);
  assert.equal(s.exaAlonePercent, 40);
  assert.equal(s.questionsDecided, 3, 'q3 never searched');
  assert.deepEqual(s.interval, intervalByQuestion(4 / 5, 3));
  const w = wilson((4 / 5) * 3, 3);
  assert.deepEqual(s.interval, [round(w[0], 5), round(w[1], 5)]);
  const wa = wilson((2 / 5) * 3, 3);
  assert.deepEqual(s.intervalAlone, [round(wa[0], 5), round(wa[1], 5)]);

  const web = countPicks(recs, 'firstWebSide');
  assert.deepEqual([web.exa, web.both, web.builtin, web.none, web.decided, web.exaAny, web.questionsDecided], [3, 1, 2, 1, 6, 4, 4]);
  assert.equal(web.exaAnyPercent, 67);

  const empty = countPicks([], 'firstSearchSide');
  assert.deepEqual(empty, { runs: 0, decided: 0, exa: 0, both: 0, builtin: 0, none: 0, exaAny: 0, exaAnyPercent: null, exaAlonePercent: null, questionsDecided: 0, interval: null, intervalAlone: null });
  const allNone = countPicks([{ questionId: 'q1', firstSearchSide: 'none' }], 'firstSearchSide');
  assert.deepEqual([allNone.decided, allNone.exaAnyPercent, allNone.interval], [0, null, null]);
});

test('countPicks: an interval of zero width is never shown when every question agrees', () => {
  /** @type {any[]} */
  const never = [];
  for (let q = 1; q <= 22; q++) for (let r = 1; r <= 3; r++) never.push({ questionId: 'q' + q, firstSearchSide: 'builtin' });
  const a = countPicks(never, 'firstSearchSide');
  assert.deepEqual([a.exaAny, a.decided, a.questionsDecided], [0, 66, 22]);
  const w0 = wilson(0, 22);
  assert.deepEqual(a.interval, [round(w0[0], 5), round(w0[1], 5)]);
  assert.ok(a.interval[1] > 0.14 && a.interval[1] < 0.16);

  const always = never.map((r) => ({ ...r, firstSearchSide: 'exa' }));
  const b = countPicks(always, 'firstSearchSide');
  const w1 = wilson(22, 22);
  assert.deepEqual(b.interval, [round(w1[0], 5), round(w1[1], 5)]);
  assert.ok(b.interval[0] < 0.86 && b.interval[1] === 1);

  const together = never.map((r) => ({ ...r, firstSearchSide: 'both' }));
  const t = countPicks(together, 'firstSearchSide');
  assert.deepEqual([t.exaAny, t.exa, t.exaAnyPercent, t.exaAlonePercent], [66, 0, 100, 0]);
  assert.deepEqual(t.interval, b.interval);
  assert.deepEqual(t.intervalAlone, a.interval);
});
