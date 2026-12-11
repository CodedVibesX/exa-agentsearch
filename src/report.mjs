// @ts-check
// Builds every published number from the run records: results/summary.json, docs/data.json and RESULTS.md.
// Usage: node src/report.mjs [--first main] [--full full] [--replication opus] [--arms setb,deferred,deferredb]
// Each label is a folder under runs/. Only --first is required to exist; missing ones are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { countPicks, median, round } from './stats.mjs';

/** @param {string} name @param {string} fallback @returns {string} */
function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/** @param {string} label @returns {{ records: any[], meta: any } | null} */
export function loadRuns(label) {
  const dir = path.join(ROOT, 'runs', label);
  const file = path.join(dir, 'records.jsonl');
  if (!fs.existsSync(file)) return null;
  /** @type {Map<string, any>} */
  const latest = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    latest.set(r.runId, r);
  }
  const metaFile = path.join(dir, 'meta.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  return { records: [...latest.values()], meta };
}

/**
 * The wordings as listed in conditions/conditions.json: their order and labels are the ones to show.
 * @returns {{ id: string, label: string, hosted?: boolean }[]}
 */
function knownConditions() {
  const file = path.join(ROOT, 'conditions', 'conditions.json');
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).conditions || [];
}

/**
 * Puts the conditions of a run in the listed order and gives them the listed labels.
 * @param {any[]} metaConditions @returns {any[]}
 */
function orderConditions(metaConditions) {
  const known = knownConditions();
  const rank = (/** @type {string} */ id) => {
    const i = known.findIndex((k) => k.id === id);
    return i < 0 ? 999 : i;
  };
  return [...metaConditions]
    .sort((a, b) => rank(a.id) - rank(b.id))
    .map((c) => {
      const k = known.find((x) => x.id === c.id);
      return k ? { ...c, label: k.label } : c;
    });
}

const CLASS_LABELS = /** @type {Record<string, string>} */ ({ quick: 'Quick fact', conditions: 'Question with conditions', find: 'Find a list of companies' });

/**
 * @param {any[]} valid valid records of one label
 * @param {{ id: string, label: string }[]} conditions
 * @param {string[]} classes
 * @param {'firstSearchSide' | 'firstWebSide'} field
 */
function pickTables(valid, conditions, classes, field) {
  return {
    byCondition: conditions.map((c) => ({ condition: c.id, ...countPicks(valid.filter((r) => r.condition === c.id), field) })),
    byConditionAndClass: conditions.flatMap((c) =>
      classes.map((k) => ({ condition: c.id, class: k, ...countPicks(valid.filter((r) => r.condition === c.id && r.questionClass === k), field) })),
    ),
  };
}

/** Titles of the extra arms, by label. */
export const ARM_TITLES = /** @type {Record<string, string>} */ ({
  setb: 'Second question set, rewritten by an outside reviewer',
  deferred: "Claude Code's full default tool set, where web tools sit behind a tool search step",
  deferredb: 'Default tool set, second question set',
});

/**
 * How the agent used the tool search step in an arm that ran with the default tool set.
 * @param {any[]} valid valid records
 */
function toolSearchUse(valid) {
  let withToolSearch = 0;
  let askedBuiltinByName = 0;
  let askedExaByName = 0;
  let askedByKeyword = 0;
  for (const r of valid) {
    const ts = (r.calls || []).filter((/** @type {any} */ c) => c.tool === 'ToolSearch');
    if (ts.length === 0) continue;
    withToolSearch++;
    const q = String(ts[0].query || '');
    if (/select:/i.test(q) && /WebSearch|WebFetch/.test(q) && !/mcp__/.test(q)) askedBuiltinByName++;
    else if (/mcp__/.test(q)) askedExaByName++;
    else askedByKeyword++;
  }
  return { runs: valid.length, withToolSearch, firstRequest: { builtInByName: askedBuiltinByName, connectorByName: askedExaByName, byKeyword: askedByKeyword } };
}

/**
 * Summary of one extra arm: the same counts as the main test for another question set or tool set.
 * @param {string} label @param {{ records: any[], meta: any }} runs
 * @param {{ questions: { id: string, class: string, text: string }[], classes: Record<string, string> }} questionFile
 */
export function buildArm(label, runs, questionFile) {
  const valid = runs.records.filter((r) => r.valid);
  const conditions = orderConditions(runs.meta.conditions || []).map((/** @type {any} */ c) => ({ id: c.id, label: c.label }));
  const classes = Object.keys(questionFile.classes);
  return {
    label,
    title: ARM_TITLES[label] || label,
    toolset: runs.meta.toolset || 'web',
    model: runs.meta.model || '',
    questionsFile: runs.meta.questionsFile || '',
    questionCount: questionFile.questions.length,
    repeats: runs.meta.repeats || 0,
    runsValid: valid.length,
    runsInvalid: runs.records.length - valid.length,
    conditions,
    firstSearch: pickTables(valid, conditions, classes, 'firstSearchSide'),
    firstWeb: pickTables(valid, conditions, classes, 'firstWebSide'),
    toolSearch: (runs.meta.toolset || 'web') === 'default' ? toolSearchUse(valid) : null,
    perQuestion: questionFile.questions.map((q) => ({
      id: q.id,
      class: q.class,
      text: q.text,
      picks: Object.fromEntries(
        conditions.map((/** @type {any} */ c) => [
          c.id,
          valid
            .filter((r) => r.questionId === q.id && r.condition === c.id)
            .sort((a, b) => a.repeat - b.repeat)
            .map((r) => ({ repeat: r.repeat, search: r.firstSearchSide, web: r.firstWebSide, webKind: r.firstWebKind })),
        ]),
      ),
    })),
  };
}

/**
 * @param {{ records: any[], meta: any }} first
 * @param {{ records: any[], meta: any } | null} full
 * @param {{ records: any[], meta: any } | null} replication
 * @param {{ questions: { id: string, class: string, text: string }[], classes: Record<string, string> }} questionFile
 * @param {any[]} [arms] extra arms, already built with buildArm
 */
export function buildSummary(first, full, replication, questionFile, arms = []) {
  const valid = first.records.filter((r) => r.valid);
  const conditions = orderConditions(first.meta.conditions || []).map((/** @type {any} */ c) => ({ id: c.id, label: c.label, server: c.server, hosted: Boolean(c.hosted), serverVersion: c.serverVersion || '', tools: c.toolsShown, instructions: c.instructions || '', projectLine: c.projectLine || '' }));
  const questionsRun = new Set(valid.map((r) => r.questionId)).size;
  const classes = Object.keys(questionFile.classes);
  const sample = valid[0] || {};

  const firstCallChars = (/** @type {any[]} */ recs, /** @type {string} */ side) =>
    recs
      .map((r) => (r.calls || []).find((/** @type {any} */ c) => c.kind === 'search' && c.side === side && c.resultChars != null))
      .filter(Boolean)
      .map((/** @type {any} */ c) => c.resultChars);

  /** @type {any} */
  const summary = {
    generatedAt: first.records.map((r) => r.at).sort().pop() || '',
    meta: {
      runDate: first.meta.runDate || (first.meta.startedAt || '').slice(0, 10),
      model: first.meta.model || sample.model || '',
      claudeCodeVersion: sample.claudeCodeVersion || '',
      exaMcpServer: first.meta.exaMcpServer || '',
      builtInTools: first.meta.builtInTools || [],
      exaTools: conditions[0] ? conditions[0].tools.map((/** @type {any} */ t) => t.name) : [],
      login: first.meta.login || '',
      questionCount: questionsRun || questionFile.questions.length,
      repeats: first.meta.repeats || 0,
      runsPlanned: (questionsRun || questionFile.questions.length) * conditions.length * (first.meta.repeats || 0),
      runsValid: valid.length,
      runsInvalid: first.records.length - valid.length,
    },
    classes: classes.map((k) => ({ id: k, label: CLASS_LABELS[k] || k, description: questionFile.classes[k] })),
    conditions,
    firstSearch: pickTables(valid, conditions, classes, 'firstSearchSide'),
    firstWeb: pickTables(valid, conditions, classes, 'firstWebSide'),
    perQuestion: questionFile.questions.map((q) => ({
      id: q.id,
      class: q.class,
      text: q.text,
      picks: Object.fromEntries(
        conditions.map((/** @type {any} */ c) => [
          c.id,
          valid
            .filter((r) => r.questionId === q.id && r.condition === c.id)
            .sort((a, b) => a.repeat - b.repeat)
            .map((r) => ({ repeat: r.repeat, search: r.firstSearchSide, web: r.firstWebSide, webKind: r.firstWebKind })),
        ]),
      ),
    })),
    payload: {
      note: 'Characters returned by the first search call of a run, by side.',
      builtin: { calls: firstCallChars(valid, 'builtin').length, medianChars: median(firstCallChars(valid, 'builtin')) },
      exa: { calls: firstCallChars(valid, 'exa').length, medianChars: median(firstCallChars(valid, 'exa')) },
    },
    full: null,
    replication: null,
    arms,
  };

  if (full) {
    const fv = full.records.filter((r) => r.valid);
    const src = { fromBuiltin: 0, fromExa: 0, fromBoth: 0, fromNeither: 0, total: 0 };
    for (const r of fv) for (const k of /** @type {(keyof typeof src)[]} */ (Object.keys(src))) src[k] += (r.answerSources || {})[k] || 0;
    const used = { builtinOnly: 0, exaOnly: 0, both: 0, neither: 0 };
    for (const r of fv) {
      const b = (r.sidesUsed || []).includes('builtin');
      const x = (r.sidesUsed || []).includes('exa');
      if (b && x) used.both++;
      else if (b) used.builtinOnly++;
      else if (x) used.exaOnly++;
      else used.neither++;
    }
    summary.full = {
      label: full.meta.label || '',
      model: full.meta.model || '',
      conditions: (full.meta.conditions || []).map((/** @type {any} */ c) => c.id),
      runsValid: fv.length,
      runsInvalid: full.records.length - fv.length,
      sidesUsed: used,
      answerSources: src,
      calls: {
        builtinSearch: fv.reduce((n, r) => n + r.searchCalls.builtin, 0),
        exaSearch: fv.reduce((n, r) => n + r.searchCalls.exa, 0),
        builtinFetch: fv.reduce((n, r) => n + r.fetchCalls.builtin, 0),
        exaFetch: fv.reduce((n, r) => n + r.fetchCalls.exa, 0),
      },
      byClass: classes.map((k) => {
        const rs = fv.filter((r) => r.questionClass === k);
        return {
          class: k,
          runs: rs.length,
          medianCalls: median(rs.map((r) => (r.calls || []).filter((/** @type {any} */ c) => c.side !== 'other').length)),
          medianSeconds: (() => {
            const m = median(rs.map((r) => r.durationMs));
            return m == null ? null : round(m / 1000, 1);
          })(),
          medianCostUsd: (() => {
            const m = median(rs.map((r) => r.costUsd));
            return m == null ? null : round(m, 3);
          })(),
        };
      }),
      sequences: fv
        .sort((a, b) => (a.questionId + a.condition).localeCompare(b.questionId + b.condition))
        .map((r) => ({ questionId: r.questionId, class: r.questionClass, condition: r.condition, repeat: r.repeat, sequence: r.sequence })),
    };
  }

  if (replication) {
    const rv = replication.records.filter((r) => r.valid);
    const rc = orderConditions(replication.meta.conditions || []).map((/** @type {any} */ c) => ({ id: c.id, label: c.label }));
    summary.replication = {
      model: replication.meta.model || '',
      conditions: rc,
      repeats: replication.meta.repeats || 0,
      runsValid: rv.length,
      runsInvalid: replication.records.length - rv.length,
      firstSearch: pickTables(rv, rc, classes, 'firstSearchSide'),
    };
  }
  return summary;
}

/** @param {number | null} share @returns {string} */
const pct = (share) => (share == null ? 'n/a' : Math.round(share * 100) + '%');
/** @param {[number, number] | null} iv @returns {string} */
const range = (iv) => (iv ? Math.round(iv[0] * 100) + ' to ' + Math.round(iv[1] * 100) + '%' : 'n/a');

/** @param {any} s the summary @returns {string} markdown */
export function renderMarkdown(s) {
  const condLabel = (/** @type {string} */ id) => (s.conditions.find((/** @type {any} */ c) => c.id === id) || { label: id }).label;
  const classLabel = (/** @type {string} */ id) => (s.classes.find((/** @type {any} */ c) => c.id === id) || { label: id }).label;
  /** @type {string[]} */
  const out = [];
  out.push('# Results');
  out.push('');
  out.push('Generated by `npm run report` from the records in `runs/`. Do not edit by hand.');
  out.push('');
  out.push('Run date ' + s.meta.runDate + '. Agent: Claude Code ' + s.meta.claudeCodeVersion + ', model `' + s.meta.model + '`, ' + s.meta.login + '.');
  out.push('Built in tools: ' + s.meta.builtInTools.map((/** @type {string} */ t) => '`' + t + '`').join(', ') + '. Exa side: ' + s.meta.exaMcpServer + ', tools ' + s.meta.exaTools.map((/** @type {string} */ t) => '`' + t + '`').join(', ') + '.');
  out.push(s.meta.questionCount + ' questions, ' + s.conditions.length + ' wordings, ' + s.meta.repeats + ' repeats: ' + s.meta.runsValid + ' valid runs, ' + s.meta.runsInvalid + ' invalid.');
  out.push('');
  out.push('## Which search tool did the agent call first');
  out.push('');
  out.push('Unit: one run. "Decided" means the run made at least one search call. The interval resamples whole questions, because repeats of one question are not independent.');
  out.push('');
  out.push('| Wording shown for the Exa tools | Runs | No search call | Built in first | Exa first | Exa share of decided runs | 95% interval |');
  out.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const r of s.firstSearch.byCondition) out.push('| ' + condLabel(r.condition) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.exa + ' | ' + pct(r.exaShare) + ' (' + r.exa + ' of ' + r.decided + ') | ' + range(r.intervalByQuestion) + ' |');
  out.push('');
  out.push('### By kind of question');
  out.push('');
  out.push('| Wording | Kind of question | Runs | No search call | Built in first | Exa first | Exa share |');
  out.push('|---|---|---:|---:|---:|---:|---:|');
  for (const r of s.firstSearch.byConditionAndClass) out.push('| ' + condLabel(r.condition) + ' | ' + classLabel(r.class) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.exa + ' | ' + pct(r.exaShare) + ' (' + r.exa + ' of ' + r.decided + ') |');
  out.push('');
  out.push('## Which web tool of any kind came first');
  out.push('');
  out.push('Same runs, but a page read counts too. On quick facts the agent often reads a page it already knows instead of searching.');
  out.push('');
  out.push('| Wording | Runs | No web call | Built in first | Exa first | Exa share |');
  out.push('|---|---:|---:|---:|---:|---:|');
  for (const r of s.firstWeb.byCondition) out.push('| ' + condLabel(r.condition) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.exa + ' | ' + pct(r.exaShare) + ' (' + r.exa + ' of ' + r.decided + ') |');
  out.push('');
  out.push('## How much text the first search call returned');
  out.push('');
  out.push('| Side | First search calls measured | Median characters returned |');
  out.push('|---|---:|---:|');
  out.push('| Built in WebSearch | ' + s.payload.builtin.calls + ' | ' + (s.payload.builtin.medianChars ?? 'n/a') + ' |');
  out.push('| Exa search | ' + s.payload.exa.calls + ' | ' + (s.payload.exa.medianChars ?? 'n/a') + ' |');
  out.push('');
  if (s.full) {
    const f = s.full;
    out.push('## Full sessions');
    out.push('');
    out.push(f.runsValid + ' sessions were left to finish (model `' + f.model + '`, wording: ' + f.conditions.map(condLabel).join(', ') + ').');
    out.push('');
    out.push('| What the agent used in a session | Sessions |');
    out.push('|---|---:|');
    out.push('| Built in tools only | ' + f.sidesUsed.builtinOnly + ' |');
    out.push('| Exa tools only | ' + f.sidesUsed.exaOnly + ' |');
    out.push('| Both | ' + f.sidesUsed.both + ' |');
    out.push('| No web tool | ' + f.sidesUsed.neither + ' |');
    out.push('');
    out.push('Calls in total: built in search ' + f.calls.builtinSearch + ', Exa search ' + f.calls.exaSearch + ', built in page reads ' + f.calls.builtinFetch + ', Exa page reads ' + f.calls.exaFetch + '.');
    out.push('');
    out.push('Links in the final answers, matched by code against what each side had returned in that session: ' + f.answerSources.total + ' links. Returned by the built in tools only: ' + f.answerSources.fromBuiltin + '. By Exa only: ' + f.answerSources.fromExa + '. By both: ' + f.answerSources.fromBoth + '. By neither: ' + f.answerSources.fromNeither + '.');
    out.push('');
    out.push('| Kind of question | Sessions | Median web calls | Median seconds | Median cost in USD at list price |');
    out.push('|---|---:|---:|---:|---:|');
    for (const r of f.byClass) out.push('| ' + classLabel(r.class) + ' | ' + r.runs + ' | ' + (r.medianCalls ?? 'n/a') + ' | ' + (r.medianSeconds ?? 'n/a') + ' | ' + (r.medianCostUsd ?? 'n/a') + ' |');
    out.push('');
  }
  for (const a of s.arms || []) {
    out.push('## ' + a.title);
    out.push('');
    out.push(a.questionCount + ' questions (`' + a.questionsFile + '`), ' + a.conditions.length + ' wordings, ' + a.repeats + ' repeats, model `' + a.model + '`: ' + a.runsValid + ' valid runs, ' + a.runsInvalid + ' invalid.');
    out.push('');
    if (a.toolSearch) {
      const t = a.toolSearch;
      out.push('In this tool set the agent sees only the names of the web tools until it loads one. ' + t.withToolSearch + ' of ' + t.runs + ' runs used the tool search step. Its first request asked for a built in tool by name in ' + t.firstRequest.builtInByName + ' runs, for a connector tool by name in ' + t.firstRequest.connectorByName + ', and used keywords in ' + t.firstRequest.byKeyword + '.');
      out.push('');
    }
    const armCond = (/** @type {string} */ id) => (a.conditions.find((/** @type {any} */ c) => c.id === id) || { label: id }).label;
    out.push('| Wording | Runs | No search call | Built in first | Exa first | Exa share of decided runs | 95% interval |');
    out.push('|---|---:|---:|---:|---:|---:|---:|');
    for (const r of a.firstSearch.byCondition) out.push('| ' + armCond(r.condition) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.exa + ' | ' + pct(r.exaShare) + ' (' + r.exa + ' of ' + r.decided + ') | ' + range(r.intervalByQuestion) + ' |');
    out.push('');
    out.push('| Wording | Kind of question | Runs | No search call | Built in first | Exa first | Exa share |');
    out.push('|---|---|---:|---:|---:|---:|---:|');
    for (const r of a.firstSearch.byConditionAndClass) out.push('| ' + armCond(r.condition) + ' | ' + classLabel(r.class) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.exa + ' | ' + pct(r.exaShare) + ' (' + r.exa + ' of ' + r.decided + ') |');
    out.push('');
  }
  if (s.replication) {
    out.push('## Second model');
    out.push('');
    out.push('The same test on `' + s.replication.model + '`: ' + s.replication.runsValid + ' valid runs.');
    out.push('');
    out.push('| Wording | Runs | No search call | Built in first | Exa first | Exa share | 95% interval |');
    out.push('|---|---:|---:|---:|---:|---:|---:|');
    for (const r of s.replication.firstSearch.byCondition) out.push('| ' + condLabel(r.condition) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.exa + ' | ' + pct(r.exaShare) + ' (' + r.exa + ' of ' + r.decided + ') | ' + range(r.intervalByQuestion) + ' |');
    out.push('');
  }
  return out.join('\n') + '\n';
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('src/report.mjs');
if (isMain) {
  const first = loadRuns(arg('first', 'main'));
  if (!first) {
    console.error('No records found in runs/' + arg('first', 'main') + '. Run the test first: npm run pick');
    process.exit(2);
  }
  const full = loadRuns(arg('full', 'full'));
  const replication = loadRuns(arg('replication', 'opus'));
  const questionFile = JSON.parse(fs.readFileSync(path.resolve(ROOT, first.meta.questionsFile || 'questions/questions.json'), 'utf8'));
  /** @type {any[]} */
  const arms = [];
  for (const label of arg('arms', 'setb,deferred,deferredb').split(',').filter(Boolean)) {
    const runs = loadRuns(label);
    if (!runs) continue;
    const qf = JSON.parse(fs.readFileSync(path.resolve(ROOT, runs.meta.questionsFile || 'questions/questions.json'), 'utf8'));
    arms.push(buildArm(label, runs, qf));
  }
  const summary = buildSummary(first, full, replication, questionFile, arms);
  fs.mkdirSync(path.join(ROOT, 'results'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'results', 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'docs', 'data.json'), JSON.stringify(summary) + '\n');
  fs.writeFileSync(path.join(ROOT, 'RESULTS.md'), renderMarkdown(summary));
  console.log('Wrote results/summary.json, docs/data.json and RESULTS.md from ' + summary.meta.runsValid + ' valid runs.');
}
