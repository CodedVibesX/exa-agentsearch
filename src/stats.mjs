// @ts-check
// Counting and intervals. Everything on the results page comes from these functions and the run records.

/**
 * Wilson score interval for a share k of n at 95 percent.
 * @param {number} k @param {number} n @returns {[number, number]}
 */
export function wilson(k, n) {
  if (n <= 0) return [0, 1];
  const z = 1.959964;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

/**
 * A small repeatable random number generator, so the resampling gives the same interval on every machine.
 * @param {number} seed @returns {() => number} numbers from 0 up to but not including 1
 */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Interval for a share when runs of the same question are not independent: whole questions are drawn again
 * with replacement, and the share is recomputed each time. Returns the 2.5th and 97.5th percentile.
 * @param {{ k: number, n: number }[]} perQuestion successes and trials for each question
 * @param {number} [draws] @param {number} [seed]
 * @returns {[number, number] | null} null when there is nothing to resample
 */
export function questionBootstrap(perQuestion, draws = 4000, seed = 20261210) {
  const usable = perQuestion.filter((q) => q.n > 0);
  if (usable.length === 0) return null;
  const rand = seeded(seed);
  /** @type {number[]} */
  const shares = [];
  for (let d = 0; d < draws; d++) {
    let k = 0;
    let n = 0;
    for (let i = 0; i < usable.length; i++) {
      const pick = usable[Math.floor(rand() * usable.length)];
      k += pick.k;
      n += pick.n;
    }
    if (n > 0) shares.push(k / n);
  }
  shares.sort((a, b) => a - b);
  const at = (/** @type {number} */ p) => shares[Math.min(shares.length - 1, Math.max(0, Math.floor(p * shares.length)))];
  return [at(0.025), at(0.975)];
}

/** @param {number[]} values @returns {number | null} */
export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** @param {number} x @param {number} [digits] @returns {number} */
export function round(x, digits = 3) {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

/**
 * Counts first picks in a set of run records.
 * @param {any[]} records valid run records
 * @param {'firstSearchSide' | 'firstWebSide'} field
 */
export function countPicks(records, field) {
  const exa = records.filter((r) => r[field] === 'exa').length;
  const builtin = records.filter((r) => r[field] === 'builtin').length;
  const none = records.filter((r) => r[field] === 'none').length;
  const decided = exa + builtin;
  /** @type {Map<string, { k: number, n: number }>} */
  const perQ = new Map();
  for (const r of records) {
    if (r[field] !== 'exa' && r[field] !== 'builtin') continue;
    const cur = perQ.get(r.questionId) || { k: 0, n: 0 };
    cur.n++;
    if (r[field] === 'exa') cur.k++;
    perQ.set(r.questionId, cur);
  }
  // When every question gave the same share (in practice: Exa never first, or always first), resampling
  // whole questions has no spread and would print an interval of zero width. That would overstate what
  // a few dozen questions can show, so the interval then counts each question once (Wilson).
  const perQuestion = [...perQ.values()];
  const shares = perQuestion.map((q) => q.k / q.n);
  const allSame = shares.length > 0 && shares.every((x) => x === shares[0]);
  const boot = allSame ? wilson(shares[0] * shares.length, shares.length) : questionBootstrap(perQuestion);
  const w = wilson(exa, decided);
  return {
    runs: records.length,
    decided,
    exa,
    builtin,
    none,
    exaShare: decided ? round(exa / decided) : null,
    intervalByQuestion: boot ? [round(boot[0]), round(boot[1])] : null,
    intervalMethod: !boot ? null : allSame ? 'each question counted once' : 'questions resampled',
    intervalWilson: decided ? [round(w[0]), round(w[1])] : null,
    questionsDecided: perQ.size,
  };
}
