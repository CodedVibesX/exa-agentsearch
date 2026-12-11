// @ts-check
// Builds every published number from the run records: results/summary.json, docs/data.json and RESULTS.md.
// Usage: node src/report.mjs [--first main] [--full full] [--replication opus] [--arms setb,deferred,deferredb]
// Each label is a folder under runs/. Only --first is required to exist; missing ones are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { countPicks, median, round } from './stats.mjs';
import { loadOutage } from './outage.mjs';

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

/**
 * The layout file: which conditions test the same text in two places, and which rows lead the page.
 * @returns {{ texts: any[], places: any[], cells: Record<string, Record<string, string>>, headline: { arm: string, candidates: string[][], also?: string[] } } | null}
 */
function loadGrid() {
  const file = path.join(ROOT, 'conditions', 'grid.json');
  if (!fs.existsSync(file)) return null;
  const g = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const t of g.texts || []) t.text = t.file && fs.existsSync(path.join(ROOT, t.file)) ? fs.readFileSync(path.join(ROOT, t.file), 'utf8').trim() : '';
  return g;
}

/** Every form of the connector with no text written for this test: the package, the hosted server with each of its two tool lists, and the plugin on each of them. */
const NO_TEXT = ['shipped', 'hostedfull', 'pluginfull', 'hosted', 'plugin'];

const CLASS_LABELS = /** @type {Record<string, string>} */ ({ quick: 'Quick fact', conditions: 'Question with conditions', find: 'Find a list of companies' });

/**
 * @param {any[]} valid valid records of one label
 * @param {{ id: string, label: string }[]} conditions
 * @param {string[]} classes
 * @param {'firstSearchSide' | 'firstWebSide'} field
 */
function pickTables(valid, conditions, classes, field) {
  return {
    byCondition: conditions.map((c) => {
      const rs = valid.filter((r) => r.condition === c.id);
      const times = rs.map((r) => String(r.at || '')).filter(Boolean).sort();
      const row = {
        condition: c.id,
        ...countPicks(rs, field),
        refusedAfterPick: rs.filter((r) => (r.exaRefused || 0) > 0).length,
        secondAttempts: rs.filter((r) => (r.attempt || 1) > 1).length,
        // the first search turn held a call to Exa's research agent tool (seen by the agent, not allowed to run)
        agentRunFirst: rs.filter((r) => r.firstSearchAgentRun).length,
        firstAt: times[0] || '',
        lastAt: times[times.length - 1] || '',
      };
      // Inside a turn that held both, which search tool was written first. It decides nothing here; it is shown because it was once counted.
      return field === 'firstSearchSide' ? { ...row, bothExaListedFirst: rs.filter((r) => r.firstSearchSide === 'both' && r.firstSearchListed === 'exa').length } : row;
    }),
    byConditionAndClass: conditions.flatMap((c) =>
      classes.map((k) => ({ condition: c.id, class: k, ...countPicks(valid.filter((r) => r.condition === c.id && r.questionClass === k), field) })),
    ),
  };
}

/** Titles of the extra arms, by label. */
export const ARM_TITLES = /** @type {Record<string, string>} */ ({
  main: 'First question set, four web tools in view',
  setb: 'Second question set, four web tools in view',
  deferred: "First question set, Claude Code's default tool set",
  deferredb: "Second question set, Claude Code's default tool set",
});

/**
 * How the agent used the tool search step in an arm that ran with the default tool set.
 * @param {any[]} valid valid records
 */
function toolSearchUse(valid) {
  let withToolSearch = 0;
  const firstRequest = { builtInByName: 0, both: 0, connectorByName: 0, otherByName: 0, byKeyword: 0 };
  for (const r of valid) {
    const ts = (r.calls || []).filter((/** @type {any} */ c) => c.tool === 'ToolSearch');
    if (ts.length === 0) continue;
    withToolSearch++;
    const q = String(ts[0].query || '');
    const builtIn = /WebSearch|WebFetch/.test(q);
    const connector = /mcp__/.test(q);
    if (!/select:/i.test(q)) firstRequest.byKeyword++;
    else if (builtIn && connector) firstRequest.both++;
    else if (connector) firstRequest.connectorByName++;
    else if (builtIn) firstRequest.builtInByName++;
    else firstRequest.otherByName++;
  }
  return { runs: valid.length, withToolSearch, firstRequest };
}

/**
 * Runs in which the agent called a shell before its first search turn. A shell can reach the web, and its
 * commands are not recorded. Only the default tool set has a shell.
 * @param {any[]} valid @returns {number}
 */
function shellBeforeSearch(valid) {
  return valid.filter((r) => {
    const calls = r.calls || [];
    const firstSearch = calls.find((/** @type {any} */ c) => (c.side === 'builtin' || c.side === 'exa') && c.kind === 'search');
    const limit = firstSearch ? firstSearch.turn : Infinity;
    return calls.some((/** @type {any} */ c) => /^(Bash|PowerShell)$/.test(c.tool) && c.turn < limit);
  }).length;
}

/**
 * What became of the shell commands the agent tried before its first search turn. The commands themselves are
 * not recorded; whether one came back, and whether it came back as an error, is.
 * @param {any[]} valid @returns {{ runs: number, calls: number, errors: number, returned: number }}
 */
function shellUse(valid) {
  const t = { runs: 0, calls: 0, errors: 0, returned: 0 };
  for (const r of valid) {
    const calls = r.calls || [];
    const firstSearch = calls.find((/** @type {any} */ c) => (c.side === 'builtin' || c.side === 'exa') && c.kind === 'search');
    const limit = firstSearch ? firstSearch.turn : Infinity;
    const shell = calls.filter((/** @type {any} */ c) => /^(Bash|PowerShell)$/.test(c.tool) && c.turn < limit);
    if (shell.length === 0) continue;
    t.runs++;
    t.calls += shell.length;
    t.errors += shell.filter((/** @type {any} */ c) => c.isError).length;
    // came back with a result that was not an error: the command ran
    t.returned += shell.filter((/** @type {any} */ c) => !c.isError && c.resultChars != null).length;
  }
  return t;
}

/** Runs in which the session listed Exa's research agent tool to the agent. @param {any[]} valid @returns {number} */
const agentRunListed = (valid) => valid.filter((r) => (r.toolsOffered || []).some((/** @type {string} */ t) => /agent_run$/.test(t))).length;

/**
 * How often a skill of Exa's plugin was invoked, in the runs of the plugin conditions.
 * @param {any[]} valid @returns {{ runs: number, skillCalls: number, listed: number }}
 */
function pluginSkillUse(valid) {
  const rs = valid.filter((r) => /^plugin/.test(r.condition));
  return {
    runs: rs.length,
    skillCalls: rs.reduce((n, r) => n + (r.calls || []).filter((/** @type {any} */ c) => c.tool === 'Skill').length, 0),
    // runs whose session listed at least one skill of the plugin to the agent
    listed: rs.filter((r) => (r.pluginSkillsListed || []).length > 0).length,
  };
}

/**
 * Why runs were dropped, with a count for each reason.
 * @param {any[]} records @returns {{ reason: string, runs: number }[]}
 */
function invalidReasons(records) {
  /** @type {Map<string, number>} */
  const m = new Map();
  for (const r of records) if (!r.valid) m.set(r.invalidReason || 'unknown', (m.get(r.invalidReason || 'unknown') || 0) + 1);
  return [...m.entries()].map(([reason, runs]) => ({ reason, runs })).sort((a, b) => b.runs - a.runs);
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
    invalidReasons: invalidReasons(runs.records),
    refusedAfterPick: valid.filter((r) => (r.exaRefused || 0) > 0).length,
    shellBeforeSearch: shellBeforeSearch(valid),
    shell: shellUse(valid),
    agentRunListed: agentRunListed(valid),
    pluginSkills: pluginSkillUse(valid),
    conditions,
    firstSearch: pickTables(valid, conditions, classes, 'firstSearchSide'),
    firstWeb: pickTables(valid, conditions, classes, 'firstWebSide'),
    toolSearch: (runs.meta.toolset || 'web') === 'default' ? toolSearchUse(valid) : null,
    // the same for every form of the connector with no text of this test, pooled
    toolSearchNoText: (runs.meta.toolset || 'web') === 'default' ? toolSearchUse(valid.filter((r) => NO_TEXT.includes(r.condition))) : null,
    // and for each wording by itself
    toolSearchByCondition: (runs.meta.toolset || 'web') === 'default' ? conditions.map((/** @type {any} */ c) => ({ condition: c.id, ...toolSearchUse(valid.filter((r) => r.condition === c.id)) })) : null,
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
  const conditions = orderConditions(first.meta.conditions || []).map((/** @type {any} */ c) => ({ id: c.id, label: c.label, server: c.server, hosted: Boolean(c.hosted), serverVersion: c.serverVersion || '', tools: c.toolsShown, instructions: c.instructions || '', projectLine: c.projectLine || '', skills: c.skills || [] }));
  const questionsRun = new Set(valid.map((r) => r.questionId)).size;
  const classes = Object.keys(questionFile.classes);
  const sample = valid[0] || {};

  const firstCallChars = (/** @type {any[]} */ recs, /** @type {string} */ side) =>
    recs
      .map((r) => (r.calls || []).find((/** @type {any} */ c) => c.kind === 'search' && c.side === side && c.resultChars != null && !c.isError))
      .filter(Boolean)
      .map((/** @type {any} */ c) => c.resultChars);

  /** @type {any} */
  const summary = {
    generatedAt: first.records.map((r) => r.at).sort().pop() || '',
    label: first.meta.label || 'main',
    title: ARM_TITLES[first.meta.label] || ARM_TITLES.main,
    toolset: first.meta.toolset || 'web',
    questionsFile: first.meta.questionsFile || '',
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
      invalidReasons: invalidReasons(first.records),
      refusedAfterPick: valid.filter((r) => (r.exaRefused || 0) > 0).length,
      shellBeforeSearch: shellBeforeSearch(valid),
      shell: shellUse(valid),
      agentRunListed: agentRunListed(valid),
      pluginSkills: pluginSkillUse(valid),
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
    const fullConditions = orderConditions(full.meta.conditions || []);
    const byCondition = fullConditions.map((/** @type {any} */ c) => {
      const rs = fv.filter((r) => r.condition === c.id);
      const u = { builtinOnly: 0, exaOnly: 0, both: 0, neither: 0 };
      const links = { fromBuiltin: 0, fromExa: 0, fromBoth: 0, fromNeither: 0, total: 0 };
      for (const r of rs) {
        const b = (r.sidesUsed || []).includes('builtin');
        const x = (r.sidesUsed || []).includes('exa');
        if (b && x) u.both++;
        else if (b) u.builtinOnly++;
        else if (x) u.exaOnly++;
        else u.neither++;
        for (const k of /** @type {(keyof typeof links)[]} */ (Object.keys(links))) links[k] += (r.answerSources || {})[k] || 0;
      }
      return {
        condition: c.id,
        label: c.label,
        sessions: rs.length,
        sessionsUsingExa: u.both + u.exaOnly,
        sidesUsed: u,
        firstSearch: countPicks(rs, 'firstSearchSide'),
        calls: {
          builtinSearch: rs.reduce((n, r) => n + r.searchCalls.builtin, 0),
          exaSearch: rs.reduce((n, r) => n + r.searchCalls.exa, 0),
          builtinFetch: rs.reduce((n, r) => n + r.fetchCalls.builtin, 0),
          exaFetch: rs.reduce((n, r) => n + r.fetchCalls.exa, 0),
        },
        answerSources: links,
      };
    });
    const withSessions = byCondition.filter((/** @type {any} */ r) => r.sessions > 0);
    summary.full = {
      label: full.meta.label || '',
      toolset: full.meta.toolset || 'web',
      agentRunListed: agentRunListed(fv),
      title: questionSetWords(full.meta.questionsFile) + ', ' + toolsetWords(full.meta.toolset),
      model: full.meta.model || '',
      conditions: withSessions.map((/** @type {any} */ r) => r.condition),
      byCondition: withSessions,
      dropped: byCondition.filter((/** @type {any} */ r) => r.sessions === 0).map((/** @type {any} */ r) => ({ condition: r.condition, label: r.label })),
      secondAttempts: fv.filter((r) => (r.attempt || 1) > 1).length,
      pluginSkills: pluginSkillUse(fv),
      invalidReasons: invalidReasons(full.records),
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

  // What leads the page, the share card and the README: a few rows of one arm, named in conditions/grid.json.
  const grid = loadGrid();
  if (grid) {
    summary.grid = { texts: grid.texts, places: grid.places, cells: grid.cells };
    const armIndex = arms.findIndex((/** @type {any} */ a) => a.label === grid.headline.arm);
    const source = armIndex >= 0 ? arms[armIndex] : summary;
    const rowOfSource = (/** @type {string} */ id) => source.firstSearch.byCondition.find((/** @type {any} */ r) => r.condition === id);
    const hasRuns = (/** @type {string} */ id) => Boolean(rowOfSource(id) && rowOfSource(id).runs > 0);
    const clean = (/** @type {string} */ id) => hasRuns(id) && rowOfSource(id).refusedAfterPick === 0;
    const lists = grid.headline.candidates.filter((/** @type {string[]} */ ids) => ids.every(hasRuns));
    // no list is complete (a small run of one's own, for example): lead with the rows that exist
    const partial = grid.headline.candidates.map((/** @type {string[]} */ l) => l.filter(hasRuns)).sort((/** @type {string[]} */ x, /** @type {string[]} */ y) => y.length - x.length)[0] || [];
    const ids = lists.find((/** @type {string[]} */ l) => l.every(clean)) || lists[0] || partial;
    summary.headline = {
      scope: armIndex >= 0 ? 'arms.' + armIndex : '',
      title: armIndex >= 0 ? source.title : summary.title,
      toolset: armIndex >= 0 ? source.toolset : 'web',
      repeats: (armIndex >= 0 ? source.repeats : summary.meta.repeats) || 0,
      rows: ids.map((/** @type {string} */ id) => {
        const r = rowOfSource(id);
        const c = knownConditions().find((x) => x.id === id) || { label: id };
        return { condition: id, label: c.label, runs: r.runs, decided: r.decided, exaAny: r.exaAny, exa: r.exa, both: r.both, builtin: r.builtin, none: r.none, agentRunFirst: r.agentRunFirst, interval: r.interval };
      }),
      why: null,
      also: [],
    };
    // why: what the agent asked the tool search step for first, in the rows shown that carry no text of this test
    const plain = ids.filter((/** @type {string} */ id) => {
      const c = /** @type {any} */ (knownConditions().find((x) => x.id === id));
      return Boolean(c) && !c.wording && !c.projectFile;
    });
    const steps = (source.toolSearchByCondition || []).filter((/** @type {any} */ t) => plain.includes(t.condition));
    const stepRuns = steps.reduce((/** @type {number} */ n, /** @type {any} */ t) => n + t.withToolSearch, 0);
    if (stepRuns > 0) {
      summary.headline.why = {
        conditions: plain,
        runs: stepRuns,
        builtInAloneByName: steps.reduce((/** @type {number} */ n, /** @type {any} */ t) => n + t.firstRequest.builtInByName, 0),
        withConnector: steps.reduce((/** @type {number} */ n, /** @type {any} */ t) => n + t.firstRequest.connectorByName + t.firstRequest.both, 0),
      };
    }
    // also: rows named in the layout file that are said next to the headline, not drawn in it
    summary.headline.also = (grid.headline.also || []).filter((/** @type {string} */ id) => hasRuns(id) && !ids.includes(id)).map((/** @type {string} */ id) => {
      const r = rowOfSource(id);
      const c = knownConditions().find((x) => x.id === id) || { label: id };
      return { condition: id, label: c.label, decided: r.decided, exaAny: r.exaAny, exa: r.exa };
    });
  }
  summary.outage = loadOutage();

  if (replication) {
    const rv = replication.records.filter((r) => r.valid);
    const rc = orderConditions(replication.meta.conditions || []).map((/** @type {any} */ c) => ({ id: c.id, label: c.label }));
    summary.replication = {
      model: replication.meta.model || '',
      toolset: replication.meta.toolset || 'web',
      questionsFile: replication.meta.questionsFile || '',
      conditions: rc,
      repeats: replication.meta.repeats || 0,
      runsValid: rv.length,
      runsInvalid: replication.records.length - rv.length,
      invalidReasons: invalidReasons(replication.records),
      refusedAfterPick: rv.filter((r) => (r.exaRefused || 0) > 0).length,
      shellBeforeSearch: shellBeforeSearch(rv),
      shell: shellUse(rv),
      agentRunListed: agentRunListed(rv),
      pluginSkills: pluginSkillUse(rv),
      firstSearch: pickTables(rv, rc, classes, 'firstSearchSide'),
    };
  }
  const everyArm = [summary.meta, ...arms, ...(summary.replication ? [summary.replication] : [])];
  summary.pluginSkills = [...everyArm, ...(summary.full ? [summary.full] : [])].reduce((t, a) => ({ runs: t.runs + (a.pluginSkills ? a.pluginSkills.runs : 0), skillCalls: t.skillCalls + (a.pluginSkills ? a.pluginSkills.skillCalls : 0), listed: t.listed + (a.pluginSkills ? a.pluginSkills.listed : 0) }), { runs: 0, skillCalls: 0, listed: 0 });
  summary.meta.totalAgentRunFirst = [summary, ...arms, ...(summary.replication ? [summary.replication] : [])].reduce((n, a) => n + a.firstSearch.byCondition.reduce((/** @type {number} */ m, /** @type {any} */ r) => m + (r.agentRunFirst || 0), 0), 0);
  summary.meta.totalAgentRunListed = everyArm.reduce((n, a) => n + (a.agentRunListed || 0), 0) + (summary.full ? summary.full.agentRunListed : 0);
  const stamps = [summary, ...arms, ...(summary.replication ? [summary.replication] : [])]
    .flatMap((a) => a.firstSearch.byCondition.flatMap((/** @type {any} */ r) => [r.firstAt, r.lastAt]))
    .concat(full ? full.records.filter((r) => r.valid).map((r) => String(r.at || '')) : [])
    .filter(Boolean)
    .sort();
  summary.meta.firstRunAt = stamps[0] || '';
  summary.meta.lastRunAt = stamps[stamps.length - 1] || '';
  summary.meta.totalInvalid = everyArm.reduce((n, a) => n + (a.runsInvalid || 0), 0) + (summary.full ? summary.full.runsInvalid : 0);
  summary.meta.totalRefusedAfterPick = everyArm.reduce((n, a) => n + (a.refusedAfterPick || 0), 0);
  summary.meta.totalRuns = valid.length + arms.reduce((/** @type {number} */ n, /** @type {any} */ a) => n + a.runsValid, 0) + (summary.replication ? summary.replication.runsValid : 0) + (summary.full ? summary.full.runsValid : 0);
  return summary;
}

/** @param {number | null | undefined} n @returns {string} a number with thousands separators */
const nf = (n) => (n == null ? 'n/a' : Number(n).toLocaleString('en-US'));
/** @param {string} iso @returns {string} day, hours and minutes of a time stamp, in UTC: "2026-12-11 00:27" */
const dayTime = (iso) => (iso ? iso.slice(0, 10) + ' ' + iso.slice(11, 16) : '');
/** @param {any} m the meta block @returns {string} when the runs were made */
const when = (m) => (m.firstRunAt && m.lastRunAt ? 'between ' + dayTime(m.firstRunAt) + ' and ' + (m.lastRunAt.slice(0, 10) === m.firstRunAt.slice(0, 10) ? m.lastRunAt.slice(11, 16) : dayTime(m.lastRunAt)) + ' UTC' : 'on ' + m.runDate);
/** @param {{ runs: number, calls: number, errors: number, returned: number }} t @returns {string} what became of the shell commands */
const shellFate = (t) => (t.returned === 0 ? (t.errors === t.calls ? 'every one came back as an error' : t.errors + ' came back as an error and the rest had no answer before the run was stopped') : t.returned + ' came back with a result and ' + t.errors + ' as an error');
/** @param {[number, number] | null} iv @returns {string} */
const range = (iv) => (iv ? Math.round(iv[0] * 100) + ' to ' + Math.round(iv[1] * 100) + '%' : 'n/a');
/** @param {string} t @returns {string} the same text with a small first letter, to continue a sentence */
const lcFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : '');
/** @param {string | undefined} file @returns {string} which question set a file holds, in words */
const questionSetWords = (file) => (/questions_b\.json$/.test(file || '') ? 'Second question set' : !file || /questions\.json$/.test(file) ? 'First question set' : 'The questions of `' + file + '`');
/** @param {string | undefined} toolset @returns {string} a tool set in words */
const toolsetWords = (toolset) => (toolset === 'default' ? "Claude Code's default tool set" : 'four web tools in view');
/** @param {any} f the whole sessions block @returns {string} what the whole sessions did not cover, as one sentence with a leading space */
const fullLimits = (f) => {
  /** @type {string[]} */
  const parts = [];
  if ((f.toolset || 'web') !== 'default') parts.push('No whole session was run in the default tool set');
  if (!(f.agentRunListed > 0)) parts.push(parts.length ? 'none with the research agent tool listed' : 'No whole session was run with the research agent tool listed');
  return parts.length ? ' ' + parts.join(', and ') + '.' : '';
};
/** @param {any} r a row of counts @returns {string} for example "31 of 68" */
const any = (r) => (r && r.decided ? r.exaAny + ' of ' + r.decided : r && r.runs ? 'no run searched' : 'not run');
/** @param {any} r a row of counts @returns {string} for example "31 of 68, 0 alone" */
const split = (r) => (r && r.decided ? r.exaAny + ' of ' + r.decided + ', ' + r.exa + ' alone' : any(r));

const HOW_TO_READ =
  'Unit: one run. A run searched when it made at least one search call. The first search turn is the first message of the agent that holds a search call. ' +
  'In that turn the agent called Exa alone, the built in search alone, or both at once. "Exa in the first search turn" is Exa alone plus both at once. ' +
  'The interval belongs to that share. It counts each question once (Wilson score interval), because repeats of one question mostly agree.';

/**
 * The tables of one arm: every wording, then every wording by kind of question.
 * @param {string[]} out @param {any} arm an object with firstSearch @param {(id: string) => string} label @param {(id: string) => string} classLabel
 */
function armTables(out, arm, label, classLabel) {
  out.push('| What the agent was shown | Runs | No search call | Built in alone | Both at once | Exa alone | Exa in the first search turn | 95% interval |');
  out.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of arm.firstSearch.byCondition) {
    out.push('| ' + label(r.condition) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.both + ' | ' + r.exa + ' | ' + (r.decided ? r.exaAny + ' of ' + r.decided + ' (' + r.exaAnyPercent + '%)' : 'n/a') + ' | ' + range(r.interval) + ' |');
  }
  out.push('');
  const both = arm.firstSearch.byCondition.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.both, 0);
  const listed = arm.firstSearch.byCondition.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + (r.bothExaListedFirst || 0), 0);
  if (both > 0) {
    out.push('In the ' + both + ' runs where both were called at once, the Exa call was written first in ' + listed + '. Both calls leave before either result exists, so that order decides nothing and is not counted.');
    out.push('');
  }
  out.push('When each wording ran, in UTC, first run to last run' + (arm.firstSearch.byCondition.some((/** @type {any} */ r) => r.secondAttempts > 0) ? ', and how many runs needed a second attempt because the first one gave no events' : '') + ':');
  out.push('');
  out.push('| What the agent was shown | First run | Last run | Second attempts | Refused after the pick |');
  out.push('|---|---:|---:|---:|---:|');
  for (const r of arm.firstSearch.byCondition) if (r.runs > 0) out.push('| ' + label(r.condition) + ' | ' + hm(r.firstAt) + ' | ' + hm(r.lastAt) + ' | ' + r.secondAttempts + ' | ' + r.refusedAfterPick + ' |');
  out.push('');
  out.push('By kind of question:');
  out.push('');
  out.push('| What the agent was shown | Kind of question | Runs | No search call | Built in alone | Both at once | Exa alone | Exa in the first search turn |');
  out.push('|---|---|---:|---:|---:|---:|---:|---:|');
  for (const r of arm.firstSearch.byConditionAndClass) {
    out.push('| ' + label(r.condition) + ' | ' + classLabel(r.class) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.both + ' | ' + r.exa + ' | ' + (r.decided ? r.exaAny + ' of ' + r.decided + ' (' + r.exaAnyPercent + '%)' : 'n/a') + ' |');
  }
  out.push('');
}

/**
 * Every arm that counts first search turns, in the order they are shown.
 * @param {any} s summary @returns {{ key: string, title: string, arm: any }[]}
 */
export function allArms(s) {
  /** @type {{ key: string, title: string, arm: any }[]} */
  const list = [{ key: s.label || 'main', title: s.title, arm: s }];
  for (const a of s.arms || []) list.push({ key: a.label, title: a.title, arm: a });
  if (s.replication) list.push({ key: 'replication', title: 'Second model, ' + lcFirst(questionSetWords(s.replication.questionsFile)) + ', ' + toolsetWords(s.replication.toolset), arm: s.replication });
  return list;
}

/** @param {any} arm @param {string} id @returns {any} the row of counts of one wording in one arm */
const rowOf = (arm, id) => (arm ? arm.firstSearch.byCondition.find((/** @type {any} */ r) => r.condition === id) : null);

/** @param {any} s the summary @returns {string} markdown */
export function renderMarkdown(s) {
  const known = knownConditions();
  const label = (/** @type {string} */ id) => (known.find((c) => c.id === id) || s.conditions.find((/** @type {any} */ c) => c.id === id) || { label: id }).label;
  const classLabel = (/** @type {string} */ id) => (s.classes.find((/** @type {any} */ c) => c.id === id) || { label: id }).label;
  const arms = allArms(s);
  /** @type {string[]} */
  const out = [];
  out.push('# Results');
  out.push('');
  out.push('Generated by `npm run report` from the records in `runs/`. Do not edit by hand.');
  out.push('');
  out.push('Runs made ' + when(s.meta) + '. Agent: Claude Code ' + s.meta.claudeCodeVersion + ', model `' + s.meta.model + '`, ' + s.meta.login + '.');
  out.push('Built in tools: ' + s.meta.builtInTools.map((/** @type {string} */ t) => '`' + t + '`').join(', ') + '. Exa side: ' + String(s.meta.exaMcpServer).replace(/^(\S+)/, '`$1`') + ', tools ' + s.meta.exaTools.map((/** @type {string} */ t) => '`' + t + '`').join(', ') + '.');
  if (s.pluginSkills && s.pluginSkills.runs > 0) out.push('A skill of the plugin was invoked ' + s.pluginSkills.skillCalls + ' times in the ' + nf(s.pluginSkills.runs) + ' runs with the plugin. The session listed the skills to the agent in ' + nf(s.pluginSkills.listed) + ' of those runs.');
  out.push(nf(s.meta.totalRuns) + ' valid runs in all arms, ' + nf(s.meta.totalInvalid) + ' dropped.' + (s.meta.totalRefusedAfterPick ? ' In ' + nf(s.meta.totalRefusedAfterPick) + ' valid runs Exa refused a call for lack of credits after the pick had been made.' : ''));
  out.push('');
  out.push('## How to read the counts');
  out.push('');
  out.push(HOW_TO_READ);
  out.push('');

  if (s.grid) {
    out.push('## The same text in two places');
    out.push('');
    out.push('Three texts, each used word for word in the standing instructions of the connector and in the `CLAUDE.md` of the project. A cell reads: Exa in the first search turn, of the runs that searched, and in how many of those Exa was called alone.');
    out.push('');
    for (const t of s.grid.texts) out.push('- **' + t.label + '**: "' + String(t.text).replace(/\s*\n\s*/g, ' ') + '"');
    out.push('');
    /** @type {string[]} */
    const gridRows = [];
    for (const a of arms) {
      for (const t of s.grid.texts) {
        const cells = s.grid.places.map((/** @type {any} */ p) => split(rowOf(a.arm, s.grid.cells[p.id][t.id])));
        if (cells.every((/** @type {string} */ c) => c === 'not run')) continue;
        gridRows.push('| ' + a.title + ' | ' + t.label + ' | ' + cells.join(' | ') + ' |');
      }
    }
    if (gridRows.length) {
      out.push('| Arm | Text | ' + s.grid.places.map((/** @type {any} */ p) => p.label).join(' | ') + ' |');
      out.push('|---|---|' + s.grid.places.map(() => '---:').join('|') + '|');
      out.push(...gridRows);
    } else {
      out.push('No arm has run these wordings yet.');
    }
    out.push('');
  }

  for (const a of arms) {
    out.push('## ' + a.title);
    out.push('');
    if (a.key === 'replication') out.push('The same test on `' + a.arm.model + '`: ' + a.arm.runsValid + ' valid runs, ' + a.arm.runsInvalid + ' invalid.');
    else if (a.arm === s) out.push(s.meta.questionCount + ' questions, ' + s.conditions.length + ' wordings, ' + s.meta.repeats + ' repeats, model `' + s.meta.model + '`: ' + s.meta.runsValid + ' valid runs, ' + s.meta.runsInvalid + ' invalid.');
    else out.push(a.arm.questionCount + ' questions (`' + a.arm.questionsFile + '`), ' + a.arm.conditions.length + ' wordings, ' + a.arm.repeats + ' repeats, model `' + a.arm.model + '`: ' + a.arm.runsValid + ' valid runs, ' + a.arm.runsInvalid + ' invalid.');
    out.push('');
    const facts = a.arm === s ? s.meta : a.arm;
    if (facts.runsInvalid > 0) {
      out.push('Dropped runs: ' + facts.invalidReasons.map((/** @type {any} */ x) => x.runs + ' (' + x.reason + ')').join(', ') + '.');
      out.push('');
    }
    if (facts.refusedAfterPick > 0) {
      out.push('In ' + facts.refusedAfterPick + ' of the valid runs of this arm Exa refused the call for lack of credits. The pick had already been made, so the run counts.');
      out.push('');
    }
    if (facts.shellBeforeSearch > 0) {
      out.push('In ' + facts.shellBeforeSearch + ' runs of this arm the agent tried a shell command before its first search turn, ' + facts.shell.calls + ' commands in all: ' + shellFate(facts.shell) + '. A shell can reach the web. The commands themselves are not recorded.');
      out.push('');
    }
    const agentRuns = a.arm.firstSearch.byCondition.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + (r.agentRunFirst || 0), 0);
    if (agentRuns > 0) {
      out.push('In ' + agentRuns + ' of the ' + nf(facts.agentRunListed) + ' runs of this arm in which Exa\'s research agent tool was listed, the first search turn held a call to it. That tool is not allowed to run in this test, and the call counts as a call to Exa: ' + a.arm.firstSearch.byCondition.filter((/** @type {any} */ r) => r.agentRunFirst > 0).map((/** @type {any} */ r) => label(r.condition) + ' ' + r.agentRunFirst).join(', ') + '.');
      out.push('');
    }
    if (a.arm.toolSearch) {
      const t = a.arm.toolSearch;
      out.push('In this tool set the agent sees only the names of the web tools until it loads one. ' + t.withToolSearch + ' of ' + t.runs + ' runs used the tool search step. Its first request asked by name for a built in tool alone in ' + t.firstRequest.builtInByName + ' runs, for a built in tool and a connector tool together in ' + t.firstRequest.both + ', for a connector tool alone in ' + t.firstRequest.connectorByName + ', for some other tool in ' + t.firstRequest.otherByName + ', and used keywords in ' + t.firstRequest.byKeyword + '.');
      out.push('');
    }
    if (a.arm.toolSearchNoText && a.arm.toolSearchNoText.withToolSearch) {
      const t = a.arm.toolSearchNoText;
      out.push('The same for every form of the connector with no text of this test, pooled (the package, the hosted server with each of its two tool lists, the plugin on each of them): ' + t.withToolSearch + ' runs used the step. Built in tool alone by name: ' + t.firstRequest.builtInByName + '. Both together: ' + t.firstRequest.both + '. Connector tool alone: ' + t.firstRequest.connectorByName + '. Another tool: ' + t.firstRequest.otherByName + '. Keywords: ' + t.firstRequest.byKeyword + '.');
      out.push('');
      out.push('| What the agent was shown | Runs that used the step | Built in tool alone, by name | Both together | Connector tool alone | Another tool | Keywords |');
      out.push('|---|---:|---:|---:|---:|---:|---:|');
      for (const t2 of a.arm.toolSearchByCondition || []) if (t2.withToolSearch > 0) out.push('| ' + label(t2.condition) + ' | ' + t2.withToolSearch + ' | ' + t2.firstRequest.builtInByName + ' | ' + t2.firstRequest.both + ' | ' + t2.firstRequest.connectorByName + ' | ' + t2.firstRequest.otherByName + ' | ' + t2.firstRequest.byKeyword + ' |');
      out.push('');
    }
    armTables(out, a.arm, label, classLabel);
    if (a.arm === s) {
      out.push('When a page read counts too (the first turn that holds any web call). On quick facts the agent often reads a page it already knows and never searches.');
      out.push('');
      out.push('| What the agent was shown | Runs | No web call | Built in alone | Both at once | Exa alone |');
      out.push('|---|---:|---:|---:|---:|---:|');
      for (const r of s.firstWeb.byCondition) out.push('| ' + label(r.condition) + ' | ' + r.runs + ' | ' + r.none + ' | ' + r.builtin + ' | ' + r.both + ' | ' + r.exa + ' |');
      out.push('');
      out.push('Text handed back by a run\'s first search call to each side that came back with a result, in characters. Built in search: median ' + nf(s.payload.builtin.medianChars) + ' over ' + nf(s.payload.builtin.calls) + ' calls. Exa search: median ' + nf(s.payload.exa.medianChars) + ' over ' + nf(s.payload.exa.calls) + ' calls.');
      out.push('');
    }
  }

  if (s.full) {
    const f = s.full;
    out.push('## Full sessions');
    out.push('');
    out.push(f.runsValid + ' sessions were left to finish (model `' + f.model + '`), one for each question and wording. This table counts every call of a session.');
    out.push('');
    if (f.secondAttempts > 0) {
      out.push(f.secondAttempts + ' of these sessions needed a second attempt, because the first one did not start.');
      out.push('');
    }
    if (f.runsInvalid > 0) {
      out.push('Dropped sessions: ' + f.invalidReasons.map((/** @type {any} */ x) => x.runs + ' (' + x.reason + ')').join(', ') + '.' + (f.dropped.length ? ' No session is left for: ' + f.dropped.map((/** @type {any} */ d) => label(d.condition)).join(', ') + '.' : ''));
      out.push('');
    }
    out.push('| What the agent was shown | Sessions | Used an Exa tool at any point | Exa in the first search turn | Built in searches | Exa searches | Built in page reads | Exa page reads | Answer links returned by built in only | by Exa only | by both |');
    out.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const r of f.byCondition || []) {
      out.push('| ' + label(r.condition) + ' | ' + r.sessions + ' | ' + r.sessionsUsingExa + ' | ' + split(r.firstSearch) + ' | ' + r.calls.builtinSearch + ' | ' + r.calls.exaSearch + ' | ' + r.calls.builtinFetch + ' | ' + r.calls.exaFetch + ' | ' + r.answerSources.fromBuiltin + ' | ' + r.answerSources.fromExa + ' | ' + r.answerSources.fromBoth + ' |');
    }
    out.push('');
    out.push('Links in the final answers were matched by code against what each side had returned in that session: ' + nf(f.answerSources.total) + ' links in all. Returned by the built in tools only: ' + nf(f.answerSources.fromBuiltin) + '. By Exa only: ' + nf(f.answerSources.fromExa) + '. By both: ' + nf(f.answerSources.fromBoth) + '. By neither: ' + nf(f.answerSources.fromNeither) + '.');
    out.push('');
    out.push('| Kind of question | Sessions | Median web calls | Median seconds | Median cost in USD at list price |');
    out.push('|---|---:|---:|---:|---:|');
    for (const r of f.byClass) out.push('| ' + classLabel(r.class) + ' | ' + r.runs + ' | ' + (r.medianCalls ?? 'n/a') + ' | ' + (r.medianSeconds == null ? 'n/a' : r.medianSeconds.toFixed(1)) + ' | ' + (r.medianCostUsd == null ? 'n/a' : r.medianCostUsd.toFixed(2)) + ' |');
    out.push('');
  }
  return out.join('\n') + '\n';
}

/** @param {string} iso @returns {string} hours and minutes of a time stamp, in UTC */
const hm = (iso) => (iso ? iso.slice(11, 16) : '');

/**
 * The first generated block of the README: the lead, the picture, the reason and the intervals.
 * @param {any} s the summary @returns {string} markdown
 */
export function renderReadmeBlock(s) {
  /** @type {string[]} */
  const out = [];
  const h = s.headline;
  if (h && h.rows.length) {
    const said = h.rows.map((/** @type {any} */ r) => r.label + ': ' + r.exaAny + ' of ' + r.decided);
    out.push('**Runs in which the agent called Exa in its first search turn. ' + said.join('. ') + '.**');
    out.push('');
    out.push('![Three rows of tiles, one tile for each run. ' + h.title.replace(/[\[\]]/g, '') + '.](docs/card.png)');
    out.push('');
    if (h.rows.some((/** @type {any} */ r) => /^plugin/.test(r.condition))) {
      out.push('How the plugin was loaded here: its skills from a local copy, and its server with a key in place of the browser sign in, which a run without a person cannot do. Exa\'s docs give the same four tools for a key and for a sign in. The tool names differ slightly from a real install. The research agent tool was listed and not allowed to run.');
      out.push('');
    }
    for (const r of h.also || []) {
      out.push(r.label + ', not in the picture: ' + r.exaAny + ' of ' + r.decided + '.');
      out.push('');
    }
    // What the line did by kind of question, in the arm of the picture and in the same tool set with the other questions.
    const lineRow = h.rows.find((/** @type {any} */ r) => Boolean((/** @type {any} */ (knownConditions().find((x) => x.id === r.condition)) || {}).projectFile));
    if (lineRow) {
      const src = h.scope ? s.arms[Number(h.scope.split('.')[1])] : s;
      const other = [s, ...(s.arms || [])].find((/** @type {any} */ a) => a !== src && a.toolset === src.toolset && a.questionsFile !== src.questionsFile && a.firstSearch.byConditionAndClass.some((/** @type {any} */ r) => r.condition === lineRow.condition && r.runs > 0));
      const kinds = (/** @type {any} */ arm) => {
        const rows = arm.firstSearch.byConditionAndClass.filter((/** @type {any} */ r) => r.condition === lineRow.condition);
        const quick = rows.find((/** @type {any} */ r) => r.class === 'quick') || { exaAny: 0, decided: 0 };
        const named = rows.filter((/** @type {any} */ r) => r.class !== 'quick');
        return named.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.exaAny, 0) + ' of ' + named.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.decided, 0) + ' runs that searched; quick facts, ' + quick.exaAny + ' of ' + quick.decided;
      };
      out.push('With the line, by kind of question: the kinds it names, ' + kinds(src) + '.' + (other ? ' ' + other.title + ': ' + kinds(other) + '.' : ''));
      out.push('');
    }
    if (h.why) {
      out.push('Why so few without the line: in this tool set the agent sees only the names of the web tools until it loads one. In the runs of the rows above that have no line, its first request was for its own search alone, by name, in ' + h.why.builtInAloneByName + ' of ' + h.why.runs + '.');
      out.push('');
    }
    const overlap = h.rows.length > 1 && h.rows[0].interval && h.rows[1].interval && h.rows[0].interval[1] >= h.rows[1].interval[0] && h.rows[1].interval[1] >= h.rows[0].interval[0];
    out.push('95% intervals (' + h.title + '), counting each question once: ' + h.rows.map((/** @type {any} */ r) => r.exaAny + ' of ' + r.decided + ' is ' + range(r.interval)).join(', ') + '.' + (overlap ? ' The first two overlap: this test cannot tell those two apart.' : '') + (h.repeats > 1 ? ' A row is the same questions asked ' + h.repeats + ' times each, not that many customers.' : ''));
  }
  return out.join('\n');
}

/**
 * The second generated block of the README: the rows by how Exa is reached, the two places grid, the replications
 * and the housekeeping counts.
 * @param {any} s the summary @returns {string} markdown
 */
export function renderReadmeCounts(s) {
  const known = knownConditions();
  const label = (/** @type {string} */ id) => (known.find((c) => c.id === id) || { label: id }).label;
  const arms = allArms(s);
  const arm = (/** @type {string} */ key) => (arms.find((a) => a.key === key) || { arm: null }).arm;
  const main = s;
  const def = arm('deferred');
  const setB = arm('setb');
  const defB = arm('deferredb');
  const rep = arm('replication');
  const fullRow = (/** @type {string} */ id) => (s.full && Array.isArray(s.full.byCondition) ? s.full.byCondition.find((/** @type {any} */ r) => r.condition === id) : null);
  const ran = (/** @type {any} */ a, /** @type {string} */ id) => Boolean(rowOf(a, id) && rowOf(a, id).runs > 0);
  /** @type {string[]} */
  const out = [];
  out.push(nf(s.meta.totalRuns) + ' runs ' + when(s.meta) + ' with Claude Code ' + s.meta.claudeCodeVersion + ', model `' + s.meta.model + '`' + (s.replication ? ', and `' + s.replication.model + '` as a second model' : '') + '. A cell reads: runs in which Exa was called in the first search turn, of the runs that made a search call. "Alone" means the built in search was not called in that turn. Otherwise both were called at once.');
  out.push('');
  /** @type {{ title: string, arm: any }[]} */
  const cols = [];
  if (def) cols.push({ title: 'default tool set', arm: def });
  cols.push({ title: 'tools in view', arm: main });

  out.push('| What the agent was shown | ' + cols.map((c) => (c.arm === main ? 'All four web tools in view' : "Claude Code's default tool set")).join(' | ') + ' |');
  out.push('|---|' + cols.map(() => '---:').join('|') + '|');
  for (const id of ['pluginfull', 'pluginfullline', 'hostedfull', 'hostedfullline', 'hosted', 'hostedline', 'plugin', 'shipped', 'projectline', 'projectneutral']) {
    if (!cols.some((c) => ran(c.arm, id))) continue;
    out.push('| ' + label(id) + ' | ' + cols.map((c) => split(rowOf(c.arm, id))).join(' | ') + ' |');
  }
  out.push('');
  if (s.meta.totalAgentRunListed > 0) {
    out.push('Exa\'s hosted server lists four tools to a client that sends a key or signs in: search, page reader and two research agent tools. To a client with no key it lists the first two. The plugin\'s address asks for a sign in, so the plugin always gets all four. The rows named "tool list served without a key" were run with a key and a filter that gives that same list, word for word (`conditions/hosted_compare.json`).');
    out.push('');
    out.push('The research agent tool was listed in ' + nf(s.meta.totalAgentRunListed) + ' runs. This test does not let it run, because one call starts a billable research run, and it counts a call to it as a call to Exa. ' + (s.meta.totalAgentRunFirst > 0 ? 'That happened in the first search turn of ' + nf(s.meta.totalAgentRunFirst) + (s.meta.totalAgentRunFirst === 1 ? ' run' : ' runs') + '.' : 'No first search turn held a call to it.'));
  }
  if (s.pluginSkills && s.pluginSkills.runs > 0) out.push('The plugin\'s skills were listed to the agent in ' + nf(s.pluginSkills.listed) + ' of the ' + nf(s.pluginSkills.runs) + ' runs with the plugin, and a skill was invoked ' + s.pluginSkills.skillCalls + ' times.');
  out.push('');

  if (s.grid) {
    out.push('The same three texts in two places, word for word. The connector side is measured on the installable package:');
    out.push('');
    const heads = s.grid.places.flatMap((/** @type {any} */ p) => cols.map((c) => p.label + ', ' + c.title));
    out.push('| Text | ' + heads.join(' | ') + ' |');
    out.push('|---|' + heads.map(() => '---:').join('|') + '|');
    for (const t of s.grid.texts) {
      out.push('| ' + t.label + ' | ' + s.grid.places.flatMap((/** @type {any} */ p) => cols.map((c) => split(rowOf(c.arm, s.grid.cells[p.id][t.id])))).join(' | ') + ' |');
    }
    out.push('');
    // what each text did to quick facts, which two of the three texts leave to any search
    const quick = (/** @type {any} */ a, /** @type {string} */ id) => {
      const r = a ? a.firstSearch.byConditionAndClass.find((/** @type {any} */ x) => x.condition === id && x.class === 'quick') : null;
      return r && r.decided ? r.exaAny + ' of ' + r.decided : 'not run';
    };
    out.push('Quick facts alone, first question set, in the same order of columns:');
    out.push('');
    out.push('| Text | ' + heads.join(' | ') + ' |');
    out.push('|---|' + heads.map(() => '---:').join('|') + '|');
    for (const t of s.grid.texts) {
      out.push('| ' + t.label + ' | ' + s.grid.places.flatMap((/** @type {any} */ p) => cols.map((c) => quick(c.arm, s.grid.cells[p.id][t.id]))).join(' | ') + ' |');
    }
    out.push('');
  }

  const keys = [...new Set([...(s.headline ? s.headline.rows.map((/** @type {any} */ r) => r.condition) : []), 'hostedfullline', 'projectline'])];
  const line = (/** @type {any} */ a) => keys.filter((/** @type {string} */ id) => ran(a, id)).map((/** @type {string} */ id) => label(id) + ': ' + split(rowOf(a, id))).join('. ');
  if (defB && line(defB)) out.push('- Second question set, rewritten by an outside reviewer, default tool set. ' + line(defB) + '.');
  if (setB && line(setB)) out.push('- Second question set, four web tools in view. ' + line(setB) + '.');
  if (rep && line(rep)) out.push('- Second model `' + rep.model + '`, ' + toolsetWords(rep.toolset) + ' only. ' + line(rep) + '.');
  if (s.full) {
    const parts = ['shipped', 'hosted', 'plugin', 'hostedline', 'projectline'].map((/** @type {string} */ id) => [id, fullRow(id)]).filter((/** @type {any[]} */ x) => x[1]).map((/** @type {any[]} */ x) => label(x[0]) + ': ' + x[1].sessionsUsingExa + ' of ' + x[1].sessions);
    if (parts.length) out.push('- Whole sessions, left to finish, ' + lcFirst(s.full.title) + ' only: sessions that used Exa at any point. ' + parts.join('. ') + '.' + fullLimits(s.full));
  }
  // The project line names two kinds of question and leaves quick facts to any search. What it did on each, in every arm.
  for (const lineId of ['pluginfullline', 'hostedfullline', 'projectline']) {
    const kinds = arms
      .map((a) => {
        const rows = a.arm.firstSearch.byConditionAndClass.filter((/** @type {any} */ r) => r.condition === lineId);
        if (rows.length === 0 || rows.every((/** @type {any} */ r) => r.runs === 0)) return null;
        const quick = rows.find((/** @type {any} */ r) => r.class === 'quick');
        const named = rows.filter((/** @type {any} */ r) => r.class !== 'quick');
        const k = named.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.exaAny, 0);
        const d = named.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.decided, 0);
        const all = named.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r.runs, 0);
        return { title: a.title, named: k + ' of ' + d + ' that searched' + (all > d ? ' (' + (all - d) + ' did not search)' : ''), quick: quick && quick.decided ? quick.exaAny + ' of ' + quick.decided : 'none searched' };
      })
      .filter(Boolean);
    if (kinds.length) out.push('- ' + label(lineId) + ', by kind of question (named kinds are questions with conditions and requests for a list). ' + kinds.map((/** @type {any} */ k) => k.title + ': named kinds ' + k.named + ', quick facts ' + k.quick).join('. ') + '.');
  }
  const why = s.headline ? s.headline.why : null;
  if (why) {
    // the same rows in the second question set
    const stepsB = defB && defB.toolSearchByCondition ? defB.toolSearchByCondition.filter((/** @type {any} */ t) => why.conditions.includes(t.condition)) : [];
    const runsB = stepsB.reduce((/** @type {number} */ n, /** @type {any} */ t) => n + t.withToolSearch, 0);
    const aloneB = stepsB.reduce((/** @type {number} */ n, /** @type {any} */ t) => n + t.firstRequest.builtInByName, 0);
    out.push('- In the default tool set the agent sees tool names only until it loads a tool. In the rows of the picture that have no line, on the first question set, its first request to the tool search step asked by name for a built in tool alone in ' + why.builtInAloneByName + ' of the ' + why.runs + ' runs that used that step, and for a connector tool, alone or together with a built in tool, in ' + why.withConnector + '.' + (runsB ? ' On the second question set: ' + aloneB + ' of ' + runsB + '.' : '') + ' `RESULTS.md` has this for every row.');
  }
  if (s.payload.builtin.medianChars != null && s.payload.exa.medianChars != null) {
    out.push('- Text handed back by a run\'s first search call to each side that came back with a result (' + lcFirst(s.title) + '): a median of ' + nf(Math.round(s.payload.builtin.medianChars)) + ' characters from the built in search (' + nf(s.payload.builtin.calls) + ' calls) and ' + nf(Math.round(s.payload.exa.medianChars)) + ' from Exa (' + nf(s.payload.exa.calls) + ' calls).');
  }
  const shells = arms.map((a) => ({ title: a.title, t: (a.arm === s ? s.meta : a.arm).shell })).filter((x) => x.t && x.t.runs > 0);
  if (shells.length) {
    const all = shells.reduce((t, x) => ({ runs: t.runs + x.t.runs, calls: t.calls + x.t.calls, errors: t.errors + x.t.errors, returned: t.returned + x.t.returned }), { runs: 0, calls: 0, errors: 0, returned: 0 });
    out.push('- The default tool set has a shell, which can reach the web. The agent tried a shell command before its first search turn in ' + all.runs + ' runs (' + shells.map((x) => x.title + ' ' + x.t.runs).join(', ') + '), ' + all.calls + ' commands in all: ' + shellFate(all) + '. The commands themselves are not recorded.');
  }
  // dropped runs and refusals, by arm
  const facts = [...arms.map((a) => ({ title: a.title, f: a.arm === s ? s.meta : a.arm })), ...(s.full ? [{ title: 'Whole sessions', f: s.full }] : [])];
  const touched = facts.filter((x) => (x.f.runsInvalid || 0) > 0 || (x.f.refusedAfterPick || 0) > 0);
  if (touched.length) {
    out.push('');
    out.push('Runs dropped, and runs in which Exa refused a call for lack of credits after the pick was made (those keep their pick):');
    out.push('');
    out.push('| Arm | Valid runs | Dropped | Refused after the pick |');
    out.push('|---|---:|---:|---:|');
    for (const x of facts) out.push('| ' + x.title + ' | ' + nf(x.f.runsValid) + ' | ' + nf(x.f.runsInvalid || 0) + ' | ' + nf(x.f.refusedAfterPick || 0) + ' |');
    out.push('');
    out.push('`METHOD.md` gives the reason for every dropped run. Runs that made no search call are valid and are not in a cell: `RESULTS.md` has them, and every other count.');
  } else {
    out.push('- Runs that made no search call are not in a cell. `RESULTS.md` has them, and every other count.');
  }
  return out.join('\n');
}

/**
 * Puts a fresh generated block into the README text, between the two marker lines of that name.
 * @param {string} readme @param {string} block @param {string} [name] marker name: results or counts
 * @returns {string}
 */
export function withReadmeBlock(readme, block, name = 'results') {
  const start = '<!-- ' + name + ':start -->';
  const end = '<!-- ' + name + ':end -->';
  const a = readme.indexOf(start);
  const b = readme.indexOf(end);
  if (a < 0 || b < a) return readme;
  return readme.slice(0, a + start.length) + '\n' + block + '\n' + readme.slice(b);
}

/**
 * The README with both generated blocks brought up to date.
 * @param {string} readme @param {any} s the summary @returns {string}
 */
export function withReadmeBlocks(readme, s) {
  return withReadmeBlock(withReadmeBlock(readme, renderReadmeBlock(s), 'results'), renderReadmeCounts(s), 'counts');
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('src/report.mjs');
if (isMain) {
  const first = loadRuns(arg('first', 'main'));
  if (!first) {
    console.error('No records found in runs/' + arg('first', 'main') + '. Run the test first: npm run pick');
    process.exit(2);
  }
  // --alone: report the --first label by itself, without the other arms of the published test.
  const alone = process.argv.includes('--alone');
  const full = alone ? null : loadRuns(arg('full', 'full'));
  const replication = alone ? null : loadRuns(arg('replication', 'opus'));
  const questionFile = JSON.parse(fs.readFileSync(path.resolve(ROOT, first.meta.questionsFile || 'questions/questions.json'), 'utf8'));
  /** @type {any[]} */
  const arms = [];
  for (const label of alone ? [] : arg('arms', 'setb,deferred,deferredb').split(',').filter(Boolean)) {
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
  const readmePath = path.join(ROOT, 'README.md');
  if (fs.existsSync(readmePath)) {
    const before = fs.readFileSync(readmePath, 'utf8');
    const after = withReadmeBlocks(before, summary);
    if (after !== before) fs.writeFileSync(readmePath, after);
  }
  console.log('Wrote results/summary.json, docs/data.json and RESULTS.md from ' + summary.meta.runsValid + ' valid runs.');
}
