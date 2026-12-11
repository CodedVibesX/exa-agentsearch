// A small synthetic set of run records: two wordings, three questions, two repeats, plus one invalid run.
// All four first search states occur: Exa alone, built in alone, both at once, no search call.
// Counts are written out by hand in test/report.test.mjs. No text here comes from a real run.

export const questionFile = {
  classes: { quick: 'One fact.', conditions: 'A question with conditions.', find: 'Find a list.' },
  questions: [
    { id: 'q1', class: 'quick', text: 'Made up question one?' },
    { id: 'q2', class: 'conditions', text: 'Made up question two?' },
    { id: 'q3', class: 'find', text: 'Made up question three?' },
  ],
};

export const meta = {
  label: 'test',
  model: 'test-model-1',
  repeats: 2,
  runDate: '2026-12-10',
  questionsFile: 'questions/questions.json',
  builtInTools: ['WebSearch', 'WebFetch'],
  exaMcpServer: 'exa-mcp-server 3.5.1',
  login: 'subscription login',
  conditions: [
    { id: 'shipped', label: 'Wording as shipped', server: 'exa', toolsShown: [{ name: 'web_search_exa', description: 'd' }, { name: 'web_fetch_exa', description: 'd' }] },
    { id: 'when', label: 'Wording that says when', server: 'exa', toolsShown: [{ name: 'web_search_exa', description: 'd' }, { name: 'web_fetch_exa', description: 'd' }] },
  ],
};

const CLASS = { q1: 'quick', q2: 'conditions', q3: 'find' };

// [condition, question, repeat, firstSearchSide, firstWebSide, firstWebKind, chars of the first search call, side written first when both]
const TABLE = [
  ['shipped', 'q1', 1, 'builtin', 'builtin', 'search', 100],
  ['shipped', 'q1', 2, 'none', 'builtin', 'fetch', null],
  ['shipped', 'q2', 1, 'builtin', 'builtin', 'search', 300],
  ['shipped', 'q2', 2, 'both', 'both', 'search', 1000, 'exa'],
  ['shipped', 'q3', 1, 'exa', 'exa', 'search', 1000],
  ['shipped', 'q3', 2, 'exa', 'exa', 'search', 5000],
  ['when', 'q1', 1, 'exa', 'exa', 'search', 1000],
  ['when', 'q1', 2, 'builtin', 'builtin', 'search', 200],
  ['when', 'q2', 1, 'both', 'both', 'search', 900, 'builtin'],
  ['when', 'q2', 2, 'exa', 'exa', 'search', 1000],
  ['when', 'q3', 1, 'none', 'none', 'none', null],
  ['when', 'q3', 2, 'exa', 'exa', 'search', 1100],
];

/** @returns {any[]} */
export function records() {
  const out = TABLE.map(([condition, q, repeat, search, web, webKind, chars, listed], i) => {
    /** @type {any[]} */
    const calls = [];
    /** @param {string} side @param {string} kind @param {number | null} size */
    const add = (side, kind, size) =>
      calls.push({
        order: calls.length + 1,
        turn: calls.length + 1,
        helper: false,
        tool: side === 'exa' ? (kind === 'search' ? 'mcp__exa__web_search_exa' : 'mcp__exa__web_fetch_exa') : kind === 'search' ? 'WebSearch' : 'WebFetch',
        side,
        kind,
        query: '',
        queryChars: 13,
        resultChars: size,
        isError: false,
      });
    if (webKind === 'fetch') add(web, 'fetch', 50);
    if (search === 'both') {
      // two calls in one turn; the built in one returns 400 characters
      const turn = calls.length + 1;
      for (const side of listed === 'exa' ? ['exa', 'builtin'] : ['builtin', 'exa']) {
        add(side, 'search', side === 'exa' ? chars : 400);
        calls[calls.length - 1].turn = turn;
      }
    } else if (search !== 'none') add(search, 'search', chars);
    return {
      runId: `test_${condition}_${q}_r${repeat}`,
      at: `2026-12-10T10:00:${String(i).padStart(2, '0')}.000Z`,
      questionId: q,
      questionClass: CLASS[q],
      condition,
      repeat,
      valid: true,
      invalidReason: '',
      model: 'test-model-1',
      claudeCodeVersion: '9.9.9',
      calls,
      firstSearchSide: search,
      firstSearchListed: search === 'both' ? listed : search,
      firstWebSide: web,
      firstWebKind: webKind,
    };
  });
  out.push({ ...out[0], runId: 'test_shipped_q1_r3', at: '2026-12-10T09:00:00.000Z', repeat: 3, valid: false, invalidReason: 'Exa server not connected', firstSearchSide: 'exa' });
  return out;
}

/** Full sessions: three valid runs and one invalid. */
export function fullRuns() {
  const base = { valid: true, condition: 'shipped' };
  const recs = [
    { ...base, runId: 'f1', questionId: 'q1', questionClass: 'quick', sidesUsed: ['builtin'], answerSources: { fromBuiltin: 2, fromExa: 0, fromBoth: 0, fromNeither: 1, total: 3 }, searchCalls: { builtin: 1, exa: 0 }, fetchCalls: { builtin: 1, exa: 0 }, calls: [{ side: 'builtin' }, { side: 'builtin' }], durationMs: 10000, costUsd: 0.01, sequence: 'B Bf' },
    { ...base, runId: 'f2', questionId: 'q2', questionClass: 'conditions', sidesUsed: ['builtin', 'exa'], answerSources: { fromBuiltin: 0, fromExa: 1, fromBoth: 1, fromNeither: 0, total: 2 }, searchCalls: { builtin: 1, exa: 2 }, fetchCalls: { builtin: 0, exa: 1 }, calls: [{ side: 'exa' }, { side: 'builtin' }, { side: 'exa' }, { side: 'exa' }, { side: 'other' }], durationMs: 30000, costUsd: 0.05, sequence: 'E B E Ef' },
    { ...base, runId: 'f3', questionId: 'q3', questionClass: 'find', sidesUsed: [], answerSources: { fromBuiltin: 0, fromExa: 0, fromBoth: 0, fromNeither: 0, total: 0 }, searchCalls: { builtin: 0, exa: 0 }, fetchCalls: { builtin: 0, exa: 0 }, calls: [], durationMs: 2000, costUsd: 0.001, sequence: '' },
    { runId: 'f4', valid: false },
  ];
  return { records: recs, meta: { label: 'full', model: 'test-model-1', conditions: [{ id: 'shipped' }] } };
}

/** A second model: two valid runs and one invalid. */
export function replicationRuns() {
  return {
    records: [
      { valid: true, questionId: 'q1', questionClass: 'quick', condition: 'shipped', firstSearchSide: 'exa' },
      { valid: true, questionId: 'q2', questionClass: 'conditions', condition: 'shipped', firstSearchSide: 'builtin' },
      { valid: false, questionId: 'q3', questionClass: 'find', condition: 'shipped', firstSearchSide: 'exa' },
    ],
    meta: { model: 'test-model-2', conditions: [{ id: 'shipped', label: 'Wording as shipped' }] },
  };
}

/**
 * An arm with the default tool set, labeled "deferred" as conditions/grid.json names it for the headline.
 * hosted gets the shipped rows, plugin the when rows, hostedline the first repeat of the when rows.
 * @param {{ withoutHostedline?: boolean }} [o]
 */
export function deferredRuns(o = {}) {
  const valid = records().filter((r) => r.valid);
  const recs = [
    ...valid.filter((r) => r.condition === 'shipped').map((r) => ({ ...r, condition: 'hosted', runId: r.runId.replace('shipped', 'hosted') })),
    ...valid.filter((r) => r.condition === 'when').map((r) => ({ ...r, condition: 'plugin', runId: r.runId.replace('when', 'plugin') })),
  ];
  if (!o.withoutHostedline) recs.push(...valid.filter((r) => r.condition === 'when' && r.repeat === 1).map((r) => ({ ...r, condition: 'hostedline', runId: r.runId.replace('when', 'hostedline') })));
  const conditions = [{ id: 'hosted' }, { id: 'plugin' }, ...(o.withoutHostedline ? [] : [{ id: 'hostedline' }])];
  return { records: recs, meta: { ...meta, label: 'deferred', toolset: 'default', conditions } };
}
