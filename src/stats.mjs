// @ts-check
// Counting and intervals. Everything on the results page comes from these functions and the run records.

/**
 * Wilson score interval for a share k of n at 95 percent. k may be a fraction.
 * @param {number} k @param {number} n @returns {[number, number]}
 */
export function wilson(k, n) {
  if (n <= 0) return [0, 1];
  const z = 1.959964;
  const p = Math.min(1, Math.max(0, k / n));
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

/**
 * The interval used for every share in this test. Repeats of one question are not independent: they
 * mostly agree. So the share is kept as it is, and the size of the sample is the number of questions,
 * not the number of runs. That is the cautious end: it treats repeats as adding nothing. One method for
 * every row, no random numbers, and a wider interval than a count of runs would give.
 * @param {number} share between 0 and 1 @param {number} questions how many questions the share rests on
 * @returns {[number, number] | null}
 */
export function intervalByQuestion(share, questions) {
  if (!(questions > 0) || !Number.isFinite(share)) return null;
  const [lo, hi] = wilson(share * questions, questions);
  // five digits are kept, so that a whole percent shown later is rounded once from the real value
  return [round(lo, 5), round(hi, 5)];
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
 * A whole percent from two counts, rounded once.
 * @param {number} k @param {number} n @returns {number | null}
 */
export function percent(k, n) {
  return n > 0 ? Math.round((100 * k) / n) : null;
}

/**
 * Counts first picks in a set of run records.
 * A pick is read from the first turn that holds a call: Exa alone, the built in tool alone, or both at once.
 * @param {any[]} records valid run records
 * @param {'firstSearchSide' | 'firstWebSide'} field
 */
export function countPicks(records, field) {
  const count = (/** @type {string} */ v) => records.filter((r) => r[field] === v).length;
  const exa = count('exa');
  const both = count('both');
  const builtin = count('builtin');
  const none = count('none');
  const decided = exa + both + builtin;
  const exaAny = exa + both;
  const questionsDecided = new Set(records.filter((r) => r[field] === 'exa' || r[field] === 'both' || r[field] === 'builtin').map((r) => r.questionId)).size;
  return {
    runs: records.length,
    // runs that made at least one call of the kind counted
    decided,
    // Exa was the only side called in the first turn
    exa,
    // Exa and the built in tool were called in the same first turn
    both,
    // the built in tool was the only side called in the first turn
    builtin,
    none,
    // Exa was called in the first turn, alone or next to the built in tool
    exaAny,
    exaAnyPercent: percent(exaAny, decided),
    exaAlonePercent: percent(exa, decided),
    questionsDecided,
    interval: decided ? intervalByQuestion(exaAny / decided, questionsDecided) : null,
    intervalAlone: decided ? intervalByQuestion(exa / decided, questionsDecided) : null,
  };
}
