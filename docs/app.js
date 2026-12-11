// Renders the results page from data.json. Every number on the page comes from that file.
// Each number or data string sits in a span with data-path (a path into data.json) or
// data-calc (a value counted from it), so tools/check_page.mjs can compare the page to the file.
'use strict';

// SITE ADDRESS: the repository link. Change it here if the repository name changes.
const REPO_URL = 'https://github.com/CodedVibesX/exa-agentsearch';
const DATA_URL = 'data.json';

// Short names for the kinds of question, over the first hero strip. Any other kind uses its label from the data.
const KIND_SHORT = { quick: 'quick facts', conditions: 'with conditions', find: 'lists' };
const STATE_TEXT = { exa: 'Exa alone', both: 'Exa and built in at once', builtin: 'Built in alone', none: 'No search call', missing: 'No valid run yet' };

/** Small element builder. */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** How a value is printed. tools/check_page.mjs holds the same rules. */
function fmt(v, how) {
  if (v == null) return 'n/a';
  if (how === 'word' || how === 'Word') {
    const w = WORDS[v] != null ? WORDS[v] : Number(v).toLocaleString('en-US');
    return how === 'Word' ? w.charAt(0).toUpperCase() + w.slice(1) : w;
  }
  if (how === 'pct') return Math.round(v * 100) + '%';
  if (how === 'int') return Math.round(v).toLocaleString('en-US');
  if (how === 'utc') return String(v).slice(0, 16).replace('T', ' ');
  if (how === 'f1') return Number(v).toFixed(1);
  if (how === 'f2') return Number(v).toFixed(2);
  if (how === 'lc') return /^Exa\b/.test(String(v)) ? String(v) : String(v).charAt(0).toLowerCase() + String(v).slice(1);
  if (typeof v === 'number') return v.toLocaleString('en-US');
  return String(v);
}

/** A value taken straight from data.json, tagged with its path. */
function N(path, value, how) {
  return el('span', { 'data-path': path, 'data-fmt': how || 'raw' }, fmt(value, how));
}

/** A number counted from data.json, tagged with the name of the count and its arguments. */
function C(name, args, value, how) {
  return el('span', { 'data-calc': name, 'data-args': JSON.stringify(args), 'data-fmt': how || null }, fmt(value, how));
}

const plural = (n, one, many) => (n === 1 ? one : many);
const get = (obj, p) => (p === '' ? obj : p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj));
const pre = (scope) => (scope ? scope + '.' : '');

function tile(state, extra) {
  return el('span', { class: 'tile ' + state + (extra ? ' ' + extra : ''), title: STATE_TEXT[state] || '' });
}

/** The states of one wording for one question, placed by repeat so a missing run leaves a gap. */
function slots(list, repeats) {
  const out = [];
  const n = Math.max(repeats || 0, ...list.map((p) => p.repeat || 0), list.length);
  for (let r = 1; r <= n; r++) {
    const pk = list.find((p) => p.repeat === r) || (list.every((p) => p.repeat == null) ? list[r - 1] : null);
    out.push(pk ? pk.search : 'missing');
  }
  return out;
}

let D = null;
/** The part of the data an arm scope names: '' is the main arm, 'arms.N' another arm, 'replication' the second model. */
const part = (scope) => get(D, scope);
const titleOf = (scope) => (scope === '' ? N('title', D.title) : scope === 'replication' ? el('span', {}, 'Second model ', el('code', {}, N('replication.model', D.replication.model))) : N(scope + '.title', part(scope).title));
const repeatsPath = (scope) => (scope === '' ? 'meta.repeats' : scope + '.repeats');

/** The label of a wording, from the arm's own list when it has one. */
function labelOf(scope, id) {
  for (const s of [scope, '']) {
    const list = (part(s) || {}).conditions || [];
    const i = list.findIndex((c) => c.id === id);
    if (i >= 0) return N(pre(s) + 'conditions.' + i + '.label', list[i].label);
  }
  const h = ((D.headline || {}).rows || []).findIndex((r) => r.condition === id);
  if (h >= 0) return N('headline.rows.' + h + '.label', D.headline.rows[h].label);
  return el('span', {}, 'a wording without a label');
}

/** A count row of an arm, with its path. */
function rowOf(scope, id, kind) {
  const p = part(scope);
  if (!p || !p.firstSearch) return null;
  const list = kind ? p.firstSearch.byConditionAndClass : p.firstSearch.byCondition;
  const i = list.findIndex((r) => r.condition === id && (!kind || r.class === kind));
  return i < 0 ? null : { r: list[i], p: pre(scope) + 'firstSearch.' + (kind ? 'byConditionAndClass' : 'byCondition') + '.' + i };
}

function classLabel(id) {
  const i = D.classes.findIndex((c) => c.id === id);
  return i < 0 ? el('span', {}, 'other') : N('classes.' + i + '.label', D.classes[i].label);
}

/** Is this wording a line in the project's CLAUDE.md? */
function isProjectLine(id) {
  const c = D.conditions.find((x) => x.id === id);
  if (c && c.projectLine) return true;
  const cells = ((D.grid || {}).cells || {}).project || {};
  return Object.values(cells).includes(id);
}

async function main() {
  document.getElementById('repo-link').href = REPO_URL;
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    D = await res.json();
  } catch (err) {
    document.getElementById('strip').append(el('p', { class: 'err' }, 'Could not load the data file: ' + err.message));
    return;
  }
  if (!D.headline) {
    // An older data file: lead with the main arm.
    D.headline = { scope: '', title: D.title, rows: D.firstSearch.byCondition.slice(0, 3).map((r) => ({ ...r, label: (D.conditions.find((c) => c.id === r.condition) || {}).label })) };
  }
  renderHero();
  renderLine();
  renderPlaces();
  renderNextTo();
  if (D.full) renderFull();
  renderOtherArms();
  renderTested();
  renderEveryRun();
  renderWordings();
  renderLimits();
  document.body.setAttribute('data-ready', '1');
}

/* ---------- 1. Hero ---------- */

/** One column per question, one tile per repeat, a gap between kinds of question. */
function tileGrid(scope, id, set, counter) {
  const p = part(scope);
  const tiles = el('div', { class: 'tiles byq', 'aria-hidden': 'true', 'data-set': set, 'data-scope': scope, 'data-cond': id });
  let group = null;
  let last = null;
  for (const q of p.perQuestion || []) {
    if (!group || q.class !== last) {
      group = el('span', { class: 'tgroup' });
      tiles.append(group);
      last = q.class;
    }
    const col = el('span', { class: 'qcol' });
    for (const s of slots(q.picks[id] || [], get(D, repeatsPath(scope)))) {
      const t = tile(s);
      if (counter) t.style.setProperty('--i', String(counter.i++));
      col.append(t);
    }
    group.append(col);
    group.style.setProperty('--n', String(group.children.length));
  }
  return tiles;
}

/** "A alone, B next to the built in search", leaving out a part that is zero unless both are. */
function aloneNext(r, p) {
  const parts = [];
  if (r.exa > 0 || r.both === 0) parts.push([N(p + '.exa', r.exa), ' alone']);
  if (r.both > 0 || r.exa === 0) parts.push([N(p + '.both', r.both), ' next to the built in search']);
  return parts.flatMap((x, i) => (i ? [', ', x] : [x]));
}

/** Every question set in the data, told apart by its questions: the main arm and each other arm. */
function questionKey(scope) {
  const p = scope === 'replication' ? D : part(scope);
  return (p.perQuestion || []).map((q) => q.text).join('\n');
}
function questionSets() {
  return new Set(['', ...(D.arms || []).map((_, i) => 'arms.' + i)].map(questionKey)).size;
}
function modelCount() {
  return new Set([D.meta.model, ...(D.arms || []).map((a) => a.model), D.replication ? D.replication.model : null, D.full ? D.full.model : null].filter(Boolean)).size;
}
/** Wordings whose standing instructions were written for this test (not Exa's hosted connector). */
function ourInstructions() {
  return D.conditions.filter((c) => c.instructions && !c.hosted).length;
}

/** Shell commands tried before the first search turn, summed over every arm: field is runs, calls, errors or returned. */
function shellSum(field) {
  return [D.meta, ...(D.arms || []), D.replication].filter(Boolean).reduce((n, a) => n + ((a.shell || {})[field] || 0), 0);
}

/** The limits that come from the data: the outage window, and the counts typed in words. */
function renderLimits() {
  const li = document.getElementById('limit-outage');
  const m = D.meta;
  const o = D.outage;
  if (li && o) {
    li.hidden = false;
    const tot = o.removedAndRunAgain && o.removedAndRunAgain.total != null ? o.removedAndRunAgain.total : null;
    li.append(el('span', {}, 'The Exa account of this test ran out of credits for a while on the run date. Every run that ended in that window',
      tot != null ? [', ', N('outage.removedAndRunAgain.total', tot), ' in all,'] : null, ' was removed, whatever it did, and run again.'));
    if (m.totalInvalid > 0) li.append(' ', N('meta.totalInvalid', m.totalInvalid), ' ', plural(m.totalInvalid, 'run is', 'runs are'), ' dropped for other reasons named in the method note.');
  }
  const sh = document.getElementById('limit-shell');
  const shells = shellSum('runs');
  if (sh && shells > 0) {
    sh.hidden = false;
    const calls = shellSum('calls');
    const errors = shellSum('errors');
    const ran = shellSum('returned');
    const S = (f, v) => C('shellSum', [f], v);
    const fate = ran === 0 && errors === calls ? ['every one came back as an error']
      : ran === 0 ? [S('errors', errors), ' came back as an error and the rest had no answer before the run was stopped']
        : [S('returned', ran), ' came back with a result and ', S('errors', errors), ' as an error'];
    sh.append('The default tool set has a shell, which can reach the web. The agent tried a shell command before its first search turn in ', S('runs', shells), ' ', plural(shells, 'run', 'runs'), ', ',
      S('calls', calls), ' ', plural(calls, 'command', 'commands'), ' in all: ', ...fate, '. The commands themselves are not recorded.');
  } else if (sh) sh.remove();
  const mk = document.getElementById('limit-models');
  const n = modelCount();
  mk.append('One client, Claude Code. One model maker (', C('modelCount', [], n, 'word'), ' Claude ', plural(n, 'model', 'models'), '). One evening of runs.');
  const qs = document.getElementById('limit-sets');
  const k = questionSets();
  if (k > 1) qs.append('There are ', C('questionSets', [], k, 'word'), ' question sets. The author\'s agent wrote the first. A reviewer from another vendor criticized it and rewrote it as the second. Both were fixed before their runs.');
  else qs.remove();
  const tx = document.getElementById('limit-texts');
  const t = ourInstructions();
  tx.append('The project lines, and the standing instructions in ', C('ourInstructions', [], t, 'word'), ' of the conditions, were written for this test. That they move the agent is no surprise. How far, and from which place, is what was measured.');
}

/** "95% interval X% to Y%." for a row with an interval. */
function intervalText(r, p) {
  if (!r.interval) return null;
  return [' ', el('span', { class: 'ivl' }, '95% interval ', N(p + '.interval.0', r.interval[0], 'pct'), ' to ', N(p + '.interval.1', r.interval[1], 'pct'), '.')];
}

function renderHero() {
  const h = D.headline;
  const scope = h.scope || '';
  const rows = h.rows;
  const lede = document.getElementById('lede');
  const first = rows[0];
  const last = rows[rows.length - 1];
  const lastP = 'headline.rows.' + (rows.length - 1);
  const pair = (a, b) => first.condition === a && last.condition === b;
  if (rows.length > 1 && pair('pluginfull', 'pluginfullline') && first.decided > 0 && last.decided > 0) {
    // the rows the report leads with: Exa's docs install Exa in Claude Code through the plugin
    lede.append('With Exa\'s official plugin loaded in Claude Code, the agent called Exa in its first search turn in ',
      N('headline.rows.0.exaAny', first.exaAny), ' of ', N('headline.rows.0.decided', first.decided), ' runs that searched. With one line added to the project\'s CLAUDE.md: ',
      N(lastP + '.exaAny', last.exaAny), ' of ', N(lastP + '.decided', last.decided), '.');
  } else if (rows.length > 1 && (pair('hosted', 'hostedline') || pair('hostedfull', 'hostedfullline')) && first.decided > 0 && last.decided > 0) {
    // the plain sentence for the rows the published report leads with
    lede.append('With Exa\'s hosted connector installed in Claude Code, the agent called Exa in its first search turn in ',
      N('headline.rows.0.exaAny', first.exaAny), ' of ', N('headline.rows.0.decided', first.decided), ' runs that searched. With one line added to the project\'s CLAUDE.md: ',
      N(lastP + '.exaAny', last.exaAny), ' of ', N(lastP + '.decided', last.decided), '.');
  } else if (rows.length > 1 && first.condition === 'hosted' && last.condition === 'projectline' && first.decided > 0 && last.decided > 0) {
    // the rows the report picks when the outage touched the hosted line
    lede.append('With Exa\'s hosted connector installed in Claude Code, the agent called Exa in its first search turn in ',
      N('headline.rows.0.exaAny', first.exaAny), ' of ', N('headline.rows.0.decided', first.decided), ' runs that searched. With Exa\'s package and one line in the project\'s CLAUDE.md: ',
      N(lastP + '.exaAny', last.exaAny), ' of ', N(lastP + '.decided', last.decided), '.');
  } else if (rows.length > 1 && isProjectLine(last.condition) && first.decided > 0) {
    lede.append('With ', N('headline.rows.0.label', first.label, 'lc'), ' in Claude Code, the agent called Exa in its first search turn in ',
      N('headline.rows.0.exaAny', first.exaAny), ' of ', N('headline.rows.0.decided', first.decided), ' runs that searched. With one line added to the project\'s CLAUDE.md: ',
      N('headline.rows.' + (rows.length - 1) + '.exaAny', last.exaAny), ' of ', N('headline.rows.' + (rows.length - 1) + '.decided', last.decided), '.');
  } else {
    lede.append('Runs in which the agent called Exa in its first search turn, of the runs that searched. ');
    rows.forEach((r, i) => lede.append(i ? ' ' : '', N('headline.rows.' + i + '.label', r.label), ': ', N('headline.rows.' + i + '.exaAny', r.exaAny), ' of ', N('headline.rows.' + i + '.decided', r.decided), '.'));
  }

  const strip = document.getElementById('strip');
  const counter = { i: 0 };
  rows.forEach((r, i) => {
    const p = 'headline.rows.' + i;
    const big = r.decided > 0
      ? el('div', { class: 'big' }, 'Exa in ', el('span', { class: 'k' }, N(p + '.exaAny', r.exaAny)), ' of ', N(p + '.decided', r.decided))
      : el('div', { class: 'big none' }, r.runs > 0 ? 'No run searched' : 'Not run yet');
    const agent = r.agentRunFirst > 0 ? [' ', N(p + '.agentRunFirst', r.agentRunFirst), ' through Exa\'s research agent tool.'] : null;
    const sub = r.decided > 0 ? el('div', { class: 'sub' }, 'of the ', plural(r.decided, 'run', 'runs'), ' that searched. ', aloneNext(r, p), '.', agent, intervalText(r, p)) : null;
    const wrap = el('div', { class: 'twrap' });
    if (i === 0) {
      // Tiny labels over the groups of columns, on the first strip only.
      const gl = el('div', { class: 'glabels', 'aria-hidden': 'true' });
      let last = null;
      let cur = null;
      for (const q of part(scope).perQuestion || []) {
        if (q.class !== last) {
          const k = D.classes.find((c) => c.id === q.class);
          cur = el('span', {}, KIND_SHORT[q.class] || (k ? k.label : ''));
          cur.style.setProperty('--n', '0');
          gl.append(cur);
          last = q.class;
        }
        cur.style.setProperty('--n', String(Number(cur.style.getPropertyValue('--n')) + 1));
      }
      wrap.append(gl);
    }
    wrap.append(tileGrid(scope, r.condition, 'hero', counter));
    const sr = el('p', { class: 'sr' }, N(p + '.runs', r.runs), ' runs: ', N(p + '.exa', r.exa), ' Exa alone, ', N(p + '.both', r.both), ' both at once, ', N(p + '.builtin', r.builtin), ' built in alone, ', N(p + '.none', r.none), ' with no search call.');
    strip.append(el('div', { class: 'srow' }, el('div', { class: 'stext' }, el('div', { class: 'who' }, N(p + '.label', r.label)), big, sub), wrap, sr));
  });

  const rep = get(D, repeatsPath(scope));
  document.getElementById('tilecap').append('One column is one question, asked ', N(repeatsPath(scope), rep), ' ', plural(rep, 'time', 'times'), '.');
  if (!strip.querySelector('.tile.missing')) document.querySelector('#legend [data-state="missing"]').remove();
  // The reason, right under the strips: what the agent asked the tool search step for first.
  const why = document.getElementById('why');
  if (h.why && h.why.runs > 0) {
    why.append('Why so few without the line: in this tool set the agent sees only the names of the web tools until it loads one. In the runs of the rows above that have no line, its first request was for its own search alone, by name, in ',
      N('headline.why.builtInAloneByName', h.why.builtInAloneByName), ' of ', N('headline.why.runs', h.why.runs), '.');
  } else why.remove();
  // Rows said next to the strips and not drawn.
  const also = document.getElementById('also');
  const al = h.also || [];
  if (al.length) {
    al.forEach((r, i) => {
      const q = 'headline.also.' + i;
      also.append(el('span', { class: 'arow' }, N(q + '.label', r.label), ', not drawn here: ', N(q + '.exaAny', r.exaAny), ' of ', N(q + '.decided', r.decided), '.'));
    });
  } else also.remove();
  document.getElementById('armname').append(N('headline.title', h.title), '.');
}

/* ---------- 2. The one line ---------- */

function copyButton(pre, label, path) {
  const btn = el('button', { class: 'copy', type: 'button', 'aria-label': 'Copy: ' + label, 'data-copy-path': path }, 'Copy');
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      btn.textContent = 'Copied';
    } catch {
      const r = document.createRange();
      r.selectNodeContents(pre);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      btn.textContent = 'Selected';
    }
    setTimeout(() => (btn.textContent = 'Copy'), 2000);
  });
  return btn;
}

/** A labeled text block with its own copy button. */
function copyBlock(label, owner, textPath, text) {
  const p = el('pre', { class: 'desc line' }, N(textPath, text));
  const tag = el('span', { class: 'tagline' }, 'Text: ', el('span', { class: 'own ' + owner }, owner === 'exa' ? 'Exa\'s own text' : 'written for this test'));
  return [el('div', { class: 'brow' }, el('div', { class: 'bt' }, el('span', { class: 'bl' }, label), tag), copyButton(p, label.textContent || label, textPath)), p];
}

/**
 * True when, in every other arm that ran the line and asks a different question set than the headline arm,
 * more than half of the quick fact runs that searched went to Exa (and there is at least one such arm).
 */
function softEdge(scope, cond, others) {
  const own = questionKey(scope);
  const arms = others.filter((s) => rowOf(s, cond) && questionKey(s) !== own);
  return arms.length > 0 && arms.every((s) => kindSum(s, cond, 'quick', 'exaAny') * 2 > kindSum(s, cond, 'quick', 'decided'));
}

/** Sum of a field over the kinds of question of one wording in one arm: every kind but quick facts, or quick facts alone. */
function kindSum(scope, cond, which, field) {
  return (part(scope).firstSearch.byConditionAndClass || [])
    .filter((r) => r.condition === cond && (which === 'quick' ? r.class === 'quick' : r.class !== 'quick'))
    .reduce((n, r) => n + (r[field] || 0), 0);
}

function renderLine() {
  const sec = document.getElementById('line');
  const ti = ((D.grid || {}).texts || []).findIndex((t) => t.id === 'first');
  const h = D.headline;
  const scope = h.scope || '';
  if (ti >= 0) {
    const lbl = el('span', {}, 'The line to paste into a project\'s CLAUDE.md');
    sec.append(...copyBlock(lbl, 'ours', 'grid.texts.' + ti + '.text', D.grid.texts[ti].text));
  }
  const rows = h.rows;
  if (rows.length < 2) return;
  const cols = [0, rows.length - 1];
  const lineCond = rows[rows.length - 1].condition;
  const head = el('tr', {}, el('th', { scope: 'col' }, 'Kind of question'), cols.map((ci) => el('th', { scope: 'col', class: ci ? 'withline' : null }, N('headline.rows.' + ci + '.label', rows[ci].label))));
  const body = D.classes.map((k) => el('tr', {}, el('th', { scope: 'row' }, classLabel(k.id)), cols.map((ci) => {
    const x = rowOf(scope, rows[ci].condition, k.id);
    if (!x || x.r.runs === 0) return el('td', { class: ci ? 'withline' : null }, el('span', { class: 'kn' }, 'not run'));
    if (x.r.decided === 0) return el('td', { class: ci ? 'withline' : null }, el('span', { class: 'kn' }, 'no search call'));
    return el('td', { class: ci ? 'withline' : null }, el('span', { class: 'kn' }, N(x.p + '.exaAny', x.r.exaAny), ' of ', N(x.p + '.decided', x.r.decided)), el('span', { class: 'ka' }, N(x.p + '.exa', x.r.exa), ' alone'));
  })));
  sec.append(
    el('h3', {}, 'What it did, by kind of question'),
    el('p', { class: 'note' }, 'Runs in which Exa was called in the first search turn, of the runs that searched. ', N('headline.title', h.title), '.'),
    el('div', { class: 'tablewrap' }, el('table', { class: 'kinds' }, el('thead', {}, head), el('tbody', {}, body))));
  // One sentence per other arm that ran the same line.
  const others = ['', ...(D.arms || []).map((_, i) => 'arms.' + i), D.replication ? 'replication' : null].filter((s) => s != null && s !== scope);
  const hasQuick = D.classes.some((k) => k.id === 'quick');
  const list = el('ul', { class: 'armlines' });
  for (const s of others) {
    if (!rowOf(s, lineCond)) continue;
    const named = [C('kindSum', [s, lineCond, 'named', 'exaAny'], kindSum(s, lineCond, 'named', 'exaAny')), ' of ', C('kindSum', [s, lineCond, 'named', 'decided'], kindSum(s, lineCond, 'named', 'decided'))];
    const quick = hasQuick ? [', quick facts ', C('kindSum', [s, lineCond, 'quick', 'exaAny'], kindSum(s, lineCond, 'quick', 'exaAny')), ' of ', C('kindSum', [s, lineCond, 'quick', 'decided'], kindSum(s, lineCond, 'quick', 'decided'))] : [];
    list.append(el('li', {}, titleOf(s), ': named kinds ', named, ' of the runs that searched', quick, '.'));
  }
  if (list.children.length) {
    const note = el('p', { class: 'note' }, 'The same wording in the other arms: runs in which Exa was called in the first search turn, of the runs that searched. Named kinds are the kinds the line names: every kind but quick facts.');
    if (hasQuick && softEdge(scope, lineCond, others)) {
      note.append(' ', el('span', { id: 'softedge' }, 'Quick facts are the soft edge of the line: in the second question set, where an outside reviewer rewrote them into longer questions, most of them went to Exa too.'));
    }
    sec.append(note, list);
  }
}

/* ---------- 3. Who says it, and what it says ---------- */

function cellCount(scope, id) {
  const x = id ? rowOf(scope, id) : null;
  if (!x || x.r.runs === 0) return [el('span', { class: 'kn none' }, 'not run')];
  if (x.r.decided === 0) return [el('span', { class: 'kn none' }, 'no search call')];
  return [el('span', { class: 'kn' }, N(x.p + '.exaAny', x.r.exaAny), ' of ', N(x.p + '.decided', x.r.decided)), el('span', { class: 'ka' }, N(x.p + '.exa', x.r.exa), ' alone')];
}

/** For the connector's column: the package version its cells were measured on, from the data. */
function serverNote(placeId) {
  const cells = (D.grid.cells || {})[placeId] || {};
  const seen = [];
  for (const id of Object.values(cells)) {
    const i = D.conditions.findIndex((c) => c.id === id);
    if (i < 0 || !D.conditions[i].serverVersion || D.conditions[i].hosted) continue;
    if (!seen.some((x) => x.v === D.conditions[i].serverVersion)) seen.push({ v: D.conditions[i].serverVersion, i });
  }
  if (!seen.length) return null;
  const vers = seen.flatMap((x, k) => [k ? ', ' : '', N('conditions.' + x.i + '.serverVersion', x.v)]);
  return ['measured on the installable package, ', plural(seen.length, 'version ', 'versions '), vers, ', where this text is the only standing instruction'];
}

function renderPlaces() {
  const g = D.grid;
  const sec = document.getElementById('places');
  if (!g) { sec.hidden = true; return; }
  const body = document.getElementById('placesbody');
  body.append(el('p', { class: 'note' }, C('gridTexts', [], g.texts.length, 'Word'), ' ', plural(g.texts.length, 'text', 'texts'), '. Each was used, word for word, in ', C('gridPlaces', [], g.places.length, 'word'), ' places: the connector\'s standing instructions, which Exa controls, and the project\'s CLAUDE.md, which the customer controls.'));
  const scopes = [D.headline.scope || '', ''].filter((s, i, a) => a.indexOf(s) === i);
  for (const scope of scopes) {
    const box = el('div', { class: 'pgrid' });
    box.append(el('div', { class: 'prow phead' }, el('span', {}, ''), g.places.map((pl, pi) => {
      const sn = pl.id === 'server' ? serverNote(pl.id) : null;
      return el('span', { class: 'ph' + (pl.id === 'project' ? ' projcol' : '') }, N('grid.places.' + pi + '.label', pl.label), el('span', { class: 'who' }, N('grid.places.' + pi + '.who', pl.who)), sn ? el('span', { class: 'snote' }, sn) : null);
    })));
    g.texts.forEach((t, ti) => {
      box.append(el('div', { class: 'prow' },
        el('span', { class: 'pt' }, N('grid.texts.' + ti + '.label', t.label)),
        g.places.map((pl, pi) => el('span', { class: 'pc' }, el('span', { class: 'pl' }, N('grid.places.' + pi + '.label', pl.label)), cellCount(scope, (g.cells[pl.id] || {})[t.id])))));
    });
    body.append(el('h3', {}, titleOf(scope)), box);
  }
  const si = g.places.findIndex((pl) => pl.id === 'server');
  const sn = si >= 0 ? serverNote('server') : null;
  body.append(el('p', { class: 'note' }, 'A cell reads: runs in which Exa was called in the first search turn, of the runs that searched, and how many of those called Exa alone.',
    // On a phone the column heads are hidden: who controls each place, and the version note, go here.
    el('span', { class: 'phoneonly' }, g.places.map((pl, pi) => [' ', N('grid.places.' + pi + '.label', pl.label), ': ', N('grid.places.' + pi + '.who', pl.who, 'lc'),
      pl.id === 'server' && sn ? [', ', sn] : null, '.']))));
  // "Who may say it" (static, in index.html) goes right after the grids.
  const may = document.getElementById('maysay');
  if (may) {
    const pi = g.texts.findIndex((t) => t.id === 'prefer');
    if (pi >= 0) {
      may.querySelector('p').append(' Of the ', C('gridTexts', [], g.texts.length, 'word'), ' texts tested here, "', N('grid.texts.' + pi + '.label', g.texts[pi].label),
        '" is the closest to a plain description. A version of it without the word prefer, tested on the hosted server, is the next thing to try.');
    }
    body.append(may);
  }
  g.texts.forEach((t, ti) => {
    const lbl = el('span', { class: 'tl' }, N('grid.texts.' + ti + '.label', t.label));
    body.append(...copyBlock(lbl, 'ours', 'grid.texts.' + ti + '.text', t.text));
  });
}

/* ---------- 4. Next to, or instead of ---------- */

const PARTS = ['exa', 'both', 'builtin', 'none'];

function bar(r, p) {
  const b = el('div', { class: 'bar', 'aria-hidden': 'true', 'data-row': p });
  if (r.runs > 0) for (const s of PARTS) if (r[s] > 0) b.append(el('span', { class: 'b-' + s, 'data-k': s, style: 'width:' + (r[s] / r.runs) * 100 + '%' }));
  return b;
}

/** One compact table per arm: a row per wording, the four counts, a small bar, and the interval on wider screens. */
function mixTable(scope) {
  const p = part(scope);
  const head = el('tr', {},
    el('th', { scope: 'col', class: 'wl' }, 'Wording'),
    PARTS.map((s) => el('th', { scope: 'col', class: 'n' }, s === 'both' ? 'Both at once' : STATE_TEXT[s])),
    el('th', { scope: 'col', class: 'bc' }, el('span', { class: 'sr' }, 'Share of runs')),
    el('th', { scope: 'col', class: 'iv' }, '95% interval'));
  const body = p.firstSearch.byCondition.map((r, i) => {
    const rp = pre(scope) + 'firstSearch.byCondition.' + i;
    // On a phone the interval column is hidden: the interval goes under the label instead.
    const ivm = r.runs > 0 && r.interval ? el('span', { class: 'ivm' }, '95% interval ', N(rp + '.interval.0', r.interval[0], 'pct'), ' to ', N(rp + '.interval.1', r.interval[1], 'pct')) : null;
    const label = el('th', { scope: 'row', class: 'wl' }, labelOf(scope, r.condition), ivm ? [' ', ivm] : null);
    if (r.runs === 0) return el('tr', { class: 'notrun' }, label, el('td', { class: 'nr', colspan: '6' }, 'Not run yet'));
    return el('tr', {}, label,
      PARTS.map((s) => el('td', { class: 'n' }, N(rp + '.' + s, r[s]))),
      el('td', { class: 'bc' }, bar(r, rp)),
      el('td', { class: 'iv' }, r.interval ? [N(rp + '.interval.0', r.interval[0], 'pct'), ' to ', N(rp + '.interval.1', r.interval[1], 'pct')] : 'n/a'));
  });
  return el('div', { class: 'mixwrap' }, el('table', { class: 'mix' }, el('thead', {}, head), el('tbody', {}, body)));
}

function barLegend() {
  return el('ul', { class: 'legend barkey', 'aria-label': 'Bar parts' },
    PARTS.map((s) => el('li', {}, el('span', { class: 'sw b-' + s, 'aria-hidden': 'true' }), s === 'both' ? 'Both at once' : STATE_TEXT[s])));
}

/** What the whole sessions did not cover, as one sentence with a leading space. */
function fullLimits(f) {
  const parts = [];
  if ((f.toolset || 'web') !== 'default') parts.push('No whole session was run in the default tool set');
  if (!(f.agentRunListed > 0)) parts.push(parts.length ? 'none with the research agent tool listed' : 'No whole session was run with the research agent tool listed');
  return parts.length ? ' ' + parts.join(', and ') + '.' : '';
}

function toolSearchText(scope) {
  const ts = part(scope).toolSearch;
  if (!ts) return null;
  const fr = ts.firstRequest || {};
  const p = pre(scope) + 'toolSearch';
  return el('p', { class: 'note ts' }, 'Here tools sit behind a loading step, used in ', N(p + '.withToolSearch', ts.withToolSearch), ' of ', N(p + '.runs', ts.runs), ' runs. Its first request named a built in tool alone in ',
    N(p + '.firstRequest.builtInByName', fr.builtInByName), ', built in and Exa together in ', N(p + '.firstRequest.both', fr.both), ', Exa alone in ', N(p + '.firstRequest.connectorByName', fr.connectorByName),
    fr.otherByName ? [', another tool in ', N(p + '.firstRequest.otherByName', fr.otherByName)] : null, fr.byKeyword ? [', and used keywords in ', N(p + '.firstRequest.byKeyword', fr.byKeyword)] : null, '.',
    installedText(scope));
}

/** The same count pooled over every form of the connector with no text of this test. */
function installedText(scope) {
  const t = part(scope).toolSearchNoText;
  if (!t || !t.withToolSearch) return null;
  const p = pre(scope) + 'toolSearchNoText';
  const fr = t.firstRequest || {};
  return [' Pooled over every form of the connector with no text of this test: a built in tool alone in ', N(p + '.firstRequest.builtInByName', fr.builtInByName), ' of ', N(p + '.withToolSearch', t.withToolSearch), '.'];
}

function renderNextTo() {
  const sec = document.getElementById('nextto');
  sec.append(barLegend(), el('p', { class: 'note' }, 'Counts are runs. The interval belongs to Exa alone plus both at once, of the runs that searched, and each interval counts each question once.'));
  const scopes = [D.headline.scope || '', ''].filter((s, i, a) => a.indexOf(s) === i);
  scopes.forEach((scope, i) => {
    if (i === 0) sec.append(el('h3', {}, titleOf(scope)), toolSearchText(scope), mixTable(scope));
    else sec.append(el('details', { class: 'fold mixfold' }, el('summary', {}, titleOf(scope)), toolSearchText(scope), mixTable(scope)));
  });
}

/** What a first search call returned, median, by side ("What was tested"). */
function payloadText() {
  const pl = D.payload;
  if (!pl || !pl.builtin || !pl.exa) return null;
  return el('p', { class: 'payload' }, el('span', { class: 'k' }, 'First search calls: '),
    'text returned, median: ', N('payload.builtin.medianChars', pl.builtin.medianChars, 'int'), ' characters from the built in search (', N('payload.builtin.calls', pl.builtin.calls), ' calls), ',
    N('payload.exa.medianChars', pl.exa.medianChars, 'int'), ' from Exa (', N('payload.exa.calls', pl.exa.calls), ' calls).');
}

/* ---------- 5. Whole sessions ---------- */

function table(head, rows, cls) {
  const t = el('table', { class: cls || null },
    el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { class: i ? 'n' : null, scope: 'col' }, h)))),
    el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => (i ? el('td', { class: 'n' }, c) : el('th', { scope: 'row' }, c)))))));
  return el('div', { class: 'tablewrap' }, t);
}

function seqTiles(seq) {
  const tiles = el('span', { class: 'tiles', 'aria-hidden': 'true' });
  for (const tok of String(seq || '').split(/\s+/).filter(Boolean)) {
    const side = tok[0] === 'E' ? 'exa' : 'builtin';
    const read = tok[1] === 'f';
    const t = tile(side, read ? 'read' : '');
    t.title = (side === 'exa' ? 'Exa' : 'Built in') + (read ? ' page read' : ' search');
    tiles.append(t);
  }
  return tiles;
}

function seqText(seq) {
  const toks = String(seq || '').split(/\s+/).filter(Boolean);
  if (!toks.length) return 'no web call';
  return toks.map((t) => (t[0] === 'E' ? 'Exa' : 'built in') + (t[1] === 'f' ? ' page read' : ' search')).join(', then ');
}

function renderFull() {
  const f = D.full;
  const sec = document.getElementById('full');
  sec.hidden = false;
  const box = document.getElementById('fullbody');
  const second = f.secondAttempts > 0 ? [' ', N('full.secondAttempts', f.secondAttempts), ' of them needed a second attempt, because the first one did not start.'] : null;
  box.append(el('p', { class: 'lead' }, 'The first call is not the whole session.'),
    el('p', { class: 'note' }, 'These sessions were left to finish, and every call was counted.',
      f.title ? [' They ran with ', N('full.title', f.title, 'lc'), ' only.'] : null,
      fullLimits(f), second,
      ' In the table, counts are sessions and searches are calls; the bar shows the sessions that used Exa.'));
  const byc = f.byCondition || [];
  if (byc.length) {
    // One compact table: a row per wording, in the pattern of "Next to, or instead of".
    const head = el('tr', {},
      el('th', { scope: 'col', class: 'wl' }, 'Wording'),
      el('th', { scope: 'col', class: 'n' }, 'Used Exa at any point'),
      el('th', { scope: 'col', class: 'n ft' }, 'First search turn'),
      el('th', { scope: 'col', class: 'n alone' }, 'Alone'),
      el('th', { scope: 'col', class: 'n' }, 'Exa searches'),
      el('th', { scope: 'col', class: 'n' }, 'Built in searches'),
      el('th', { scope: 'col', class: 'bc' }, el('span', { class: 'sr' }, 'Share of sessions that used Exa')));
    const body = byc.map((r, i) => {
      const p = 'full.byCondition.' + i;
      const ca = r.calls || {};
      const fs1 = r.firstSearch;
      const b = el('div', { class: 'bar', 'aria-hidden': 'true' });
      if (r.sessions > 0) {
        b.append(el('span', { class: 'b-exa', style: 'width:' + (r.sessionsUsingExa / r.sessions) * 100 + '%' }));
        b.append(el('span', { class: 'b-builtin', style: 'width:' + (1 - r.sessionsUsingExa / r.sessions) * 100 + '%' }));
      }
      const label = el('th', { scope: 'row', class: 'wl' }, N(p + '.label', r.label));
      if (!(r.sessions > 0)) return el('tr', { class: 'fullrow' }, label, el('td', { class: 'nr', colspan: '6' }, 'No whole sessions yet'));
      return el('tr', { class: 'fullrow' }, label,
        el('td', { class: 'n' }, N(p + '.sessionsUsingExa', r.sessionsUsingExa), ' of ', N(p + '.sessions', r.sessions)),
        el('td', { class: 'n ft' }, fs1 && fs1.decided > 0
          ? [N(p + '.firstSearch.exaAny', fs1.exaAny), ' of ', N(p + '.firstSearch.decided', fs1.decided), el('span', { class: 'al' }, ', ', N(p + '.firstSearch.exa', fs1.exa), ' alone')]
          : 'no search'),
        // On a phone "alone" gets its own narrow column instead of a second line.
        el('td', { class: 'n alone' }, fs1 && fs1.decided > 0 ? N(p + '.firstSearch.exa', fs1.exa) : null),
        el('td', { class: 'n' }, N(p + '.calls.exaSearch', ca.exaSearch)),
        el('td', { class: 'n' }, N(p + '.calls.builtinSearch', ca.builtinSearch)),
        el('td', { class: 'bc' }, b));
    });
    box.append(el('div', { class: 'mixwrap' }, el('table', { class: 'mix full', id: 'fullrows' }, el('thead', {}, head), el('tbody', {}, body))));
  } else {
    const u = f.sidesUsed || {};
    box.append(el('p', {}, 'The agent used Exa at any point in ', C('fullAnyExa', [], (u.both || 0) + (u.exaOnly || 0)), ' of ', N('full.runsValid', f.runsValid), ' ', plural(f.runsValid, 'session', 'sessions'), '.'));
  }
  // Wordings with no valid session: one muted line each, no bar, and the reasons once.
  const dropped = f.dropped || [];
  if (dropped.length) {
    const dl = el('div', { class: 'droplist', id: 'dropped' });
    dropped.forEach((d, i) => dl.append(el('p', { class: 'dropped' }, N('full.dropped.' + i + '.label', d.label), ': not measured.')));
    box.append(dl);
  }
  const u = f.sidesUsed || {};
  const a = f.answerSources || {};
  const calls = f.calls || {};
  const totals = el('details', { class: 'fold' }, el('summary', {}, 'All whole sessions together: ', N('full.runsValid', f.runsValid), ' ', plural(f.runsValid, 'session', 'sessions')));
  totals.append(
    ...(f.model ? [el('p', { class: 'note' }, 'Model ', el('code', {}, N('full.model', f.model)), '.')] : []),
    el('h3', {}, 'What the agent used'),
    table(['In one session', 'Sessions'], [
      ['Built in tools only', N('full.sidesUsed.builtinOnly', u.builtinOnly)],
      ['Exa tools only', N('full.sidesUsed.exaOnly', u.exaOnly)],
      ['Both', N('full.sidesUsed.both', u.both)],
      ['No web tool', N('full.sidesUsed.neither', u.neither)],
    ]),
    el('p', { class: 'note' }, 'Calls in total: built in search ', N('full.calls.builtinSearch', calls.builtinSearch), ', Exa search ', N('full.calls.exaSearch', calls.exaSearch), ', built in page reads ', N('full.calls.builtinFetch', calls.builtinFetch), ', Exa page reads ', N('full.calls.exaFetch', calls.exaFetch), '.'),
    el('h3', {}, 'Links in the final answers'),
    el('p', { class: 'note' }, 'Each link in an answer was matched by code against what each side had returned in that session.'),
    table(['Link was returned by', 'Links'], [
      ['Built in tools only', N('full.answerSources.fromBuiltin', a.fromBuiltin)],
      ['Exa only', N('full.answerSources.fromExa', a.fromExa)],
      ['Both', N('full.answerSources.fromBoth', a.fromBoth)],
      ['Neither', N('full.answerSources.fromNeither', a.fromNeither)],
      ['All links', N('full.answerSources.total', a.total)],
    ]),
  );
  const rs = f.invalidReasons || [];
  if (rs.length) {
    totals.append(el('p', { class: 'note' }, 'Sessions dropped: ', rs.map((x, i) => [i ? ', ' : '', N('full.invalidReasons.' + i + '.runs', x.runs), ' because ', N('full.invalidReasons.' + i + '.reason', x.reason)]), '.'));
  }
  if (byc.length) {
    totals.append(el('h3', {}, 'Answer links by wording'),
      table(['Wording', 'Only Exa', 'Only built in'], byc.map((r, i) => [N('full.byCondition.' + i + '.label', r.label), N('full.byCondition.' + i + '.answerSources.fromExa', (r.answerSources || {}).fromExa), N('full.byCondition.' + i + '.answerSources.fromBuiltin', (r.answerSources || {}).fromBuiltin)]), 'short links'),
      el('p', { class: 'note' }, 'Links in the final answers that only one side had returned in that session.'));
  }
  if ((f.byClass || []).length) {
    totals.append(el('h3', {}, 'By kind of question'),
      table(['Kind', 'Sessions', 'Calls', 'Seconds', 'Cost $'],
        f.byClass.map((r, i) => [classLabel(r.class), N('full.byClass.' + i + '.runs', r.runs), N('full.byClass.' + i + '.medianCalls', r.medianCalls), N('full.byClass.' + i + '.medianSeconds', r.medianSeconds, 'f1'), N('full.byClass.' + i + '.medianCostUsd', r.medianCostUsd, 'f2')]), 'short'),
      el('p', { class: 'note' }, 'Calls, Seconds and Cost are medians per session: web calls, seconds of wall time, and US dollars at list price.'));
  }
  box.append(totals);
  if ((f.sequences || []).length) {
    const list = el('div', {});
    const conds = [...new Set(f.sequences.map((s) => s.condition))];
    for (const c of conds) {
      const fi = byc.findIndex((r) => r.condition === c);
      list.append(el('h4', {}, fi >= 0 ? N('full.byCondition.' + fi + '.label', byc[fi].label) : labelOf('', c)));
      f.sequences.forEach((s, i) => {
        if (s.condition !== c) return;
        const q = 'full.sequences.' + i;
        list.append(el('div', { class: 'seq' },
          el('span', { class: 'who' }, N(q + '.questionId', s.questionId), s.repeat != null ? [' repeat ', N(q + '.repeat', s.repeat)] : null),
          seqTiles(s.sequence),
          el('span', { class: 'sr' }, seqText(s.sequence))));
      });
    }
    box.append(el('details', { class: 'fold' }, el('summary', {}, 'Call order in each session: ', C('seqCount', [], f.sequences.length), ' ', plural(f.sequences.length, 'session', 'sessions')),
      el('h3', {}, 'Call order in each session'),
      el('ul', { class: 'legend' },
        el('li', {}, el('span', { class: 'tile exa', 'aria-hidden': 'true' }), 'Exa search'),
        el('li', {}, el('span', { class: 'tile exa read', 'aria-hidden': 'true' }), 'Exa page read'),
        el('li', {}, el('span', { class: 'tile builtin', 'aria-hidden': 'true' }), 'Built in search'),
        el('li', {}, el('span', { class: 'tile builtin read', 'aria-hidden': 'true' }), 'Built in page read')),
      el('p', { class: 'note' }, 'One row per session, in call order, left to right. The label is the question and the repeat.'),
      list));
  }
}

/* ---------- 6. Other arms, what was tested, every run, the texts ---------- */

function armFacts(scope) {
  const a = part(scope);
  const p = pre(scope);
  if (scope === 'replication') {
    return el('p', { class: 'note' }, 'The same first call test on model ', el('code', {}, N('replication.model', a.model)), a.repeats ? [', ', N('replication.repeats', a.repeats), ' ', plural(a.repeats, 'repeat', 'repeats')] : null, ': ', N('replication.runsValid', a.runsValid), ' valid runs, ', N('replication.runsInvalid', a.runsInvalid), ' invalid.');
  }
  return el('p', { class: 'note' }, 'Questions from ', el('code', {}, N(p + 'questionsFile', a.questionsFile)), ': ', N(p + 'questionCount', a.questionCount), ' questions, ', C('conditionCount', [scope], a.conditions.length), ' ', plural(a.conditions.length, 'wording', 'wordings'), ', ', N(p + 'repeats', a.repeats), ' ', plural(a.repeats, 'repeat', 'repeats'), ', model ', el('code', {}, N(p + 'model', a.model)), '. ', N(p + 'runsValid', a.runsValid), ' valid runs, ', N(p + 'runsInvalid', a.runsInvalid), ' invalid.');
}

function renderOtherArms() {
  const host = document.getElementById('arms');
  const hs = D.headline.scope || '';
  const scopes = (D.arms || []).map((_, i) => 'arms.' + i).filter((s) => s !== hs);
  if (D.replication) scopes.push('replication');
  if (!scopes.length) { host.closest('section').hidden = true; return; }
  for (const scope of scopes) {
    host.append(el('details', { class: 'fold arm' },
      el('summary', {}, el('span', { class: 'sk' }, titleOf(scope))),
      armDiff(scope, hs), armFacts(scope), toolSearchText(scope), mixTable(scope)));
  }
}

/** The tool set, question set and model of an arm, with the data path of each. */
function armInfo(scope) {
  if (scope === 'replication') return { toolset: 'web', model: D.replication.model, modelPath: 'replication.model', qkey: questionKey(''), file: null };
  if (scope === '') return { toolset: 'web', model: D.meta.model, modelPath: 'meta.model', qkey: questionKey(''), file: null };
  const a = part(scope);
  return { toolset: a.toolset, model: a.model, modelPath: scope + '.model', qkey: questionKey(scope), file: a.questionsFile, filePath: scope + '.questionsFile' };
}

const TOOLSET_TEXT = { web: 'only the four web tools in view', default: 'Claude Code\'s default tool set, where tools sit behind a tool search step' };

/** What differs between an arm and the arm the page leads with, built from their tool sets, questions and models. */
function armDiff(scope, hs) {
  const a = armInfo(scope);
  const h = armInfo(hs);
  const parts = [];
  if (a.toolset !== h.toolset) parts.push(['Tool set: ', TOOLSET_TEXT[a.toolset] || a.toolset, ', not ', TOOLSET_TEXT[h.toolset] || h.toolset, '.']);
  if (a.qkey !== h.qkey) {
    parts.push(a.file && h.file
      ? ['Questions: ', el('code', {}, N(a.filePath, a.file)), ', not ', el('code', {}, N(h.filePath, h.file)), '.']
      : ['Questions: a different question set.']);
  }
  if (a.model !== h.model) parts.push(['Model: ', el('code', {}, N(a.modelPath, a.model)), ', not ', el('code', {}, N(h.modelPath, h.model)), '.']);
  if (!parts.length) parts.push(['Same tool set, questions and model; only the wordings differ.']);
  return el('p', { class: 'diff' }, 'What differs from the arm the page leads with (', titleOf(hs), '). ', parts.flatMap((x, i) => [i ? ' ' : '', x]));
}

function renderTested() {
  const m = D.meta;
  const box = document.getElementById('tested');
  // Hosted versions, each once.
  const seen = [];
  D.conditions.forEach((c, i) => { if (c.hosted && c.serverVersion && !seen.some((x) => x.v === c.serverVersion)) seen.push({ v: c.serverVersion, i }); });
  const vers = seen.flatMap((x, k) => (k ? [', ', N('conditions.' + x.i + '.serverVersion', x.v)] : [N('conditions.' + x.i + '.serverVersion', x.v)]));
  box.append(
    el('p', {}, el('span', { class: 'k' }, 'Agent: '), 'Claude Code ', N('meta.claudeCodeVersion', m.claudeCodeVersion), ', model ', el('code', {}, N('meta.model', m.model)),
      D.replication ? [', and ', el('code', {}, N('replication.model', D.replication.model)), ' as a second model'] : null, '. ', N('meta.login', m.login), '. Runs made between ', N('meta.firstRunAt', m.firstRunAt, 'utc'), ' and ', N('meta.lastRunAt', m.lastRunAt, 'utc'), ' UTC.'),
    el('p', {}, el('span', { class: 'k' }, 'Built in tools: '), joinCodes(m.builtInTools, 'meta.builtInTools'), '. They are never changed.'),
    el('p', {}, el('span', { class: 'k' }, 'Exa side: '), el('code', {}, N('meta.exaMcpServer', m.exaMcpServer)), ' installed from its package, tools ', joinCodes(m.exaTools, 'meta.exaTools'), '.',
      seen.length ? [' The hosted wordings use Exa\'s hosted connector, ', plural(seen.length, 'version ', 'versions '), vers, '.'] : null),
    el('p', {}, el('span', { class: 'k' }, 'Size: '), m.totalRuns != null ? [N('meta.totalRuns', m.totalRuns), ' valid runs in all arms. '] : null,
      N('title', D.title), ': ', N('meta.questionCount', m.questionCount), ' questions, ', C('conditionCount', [''], D.conditions.length), ' wordings, ', N('meta.repeats', m.repeats), ' ', plural(m.repeats, 'repeat', 'repeats'), ', ',
      N('meta.runsValid', m.runsValid), ' valid runs of ', N('meta.runsPlanned', m.runsPlanned), ' planned, ', N('meta.runsInvalid', m.runsInvalid), ' invalid.'),
  );
  (D.arms || []).forEach((a, i) => box.append(el('p', {}, el('span', { class: 'k' }, N('arms.' + i + '.title', a.title), ': '), [...armFacts('arms.' + i).childNodes])));
  const rp = D.replication;
  if (rp) {
    box.append(el('p', { class: 'repsize' }, el('span', { class: 'k' }, 'Second model: '), el('code', {}, N('replication.model', rp.model)), ', ',
      N('replication.runsValid', rp.runsValid), ' valid ', plural(rp.runsValid, 'run', 'runs'), ', ', C('conditionCount', ['replication'], (rp.conditions || []).length), ' ', plural((rp.conditions || []).length, 'wording', 'wordings'), ', ',
      N('replication.repeats', rp.repeats), ' ', plural(rp.repeats, 'repeat', 'repeats'), '.'));
  }
  // The research agent tool of the hosted server, and the plugin's skills.
  const ar = m.totalAgentRunFirst;
  const ag = el('p', { id: 'agenttool' },
    'Exa\'s hosted server lists four tools to a client that sends a key or signs in: search, page reader and two research agent tools. To a client with no key it lists the first two. The plugin\'s address asks for a sign in, so the plugin always gets all four. The research agent tool was listed in ',
    N('meta.totalAgentRunListed', m.totalAgentRunListed), ' ', plural(m.totalAgentRunListed, 'run', 'runs'),
    '. The agent sees it and may not run it here, because one call starts a billable research run, and a call to it counts as a call to Exa.');
  if (ar != null) ag.append(' ', ...(ar > 0 ? ['That happened in the first search turn of ', N('meta.totalAgentRunFirst', ar), ' ', plural(ar, 'run', 'runs'), '.'] : ['No first search turn held a call to it.']));
  const ps = D.pluginSkills;
  if (ps && ps.runs > 0) ag.append(' A skill of the plugin was invoked ', N('pluginSkills.skillCalls', ps.skillCalls), ' ', plural(ps.skillCalls, 'time', 'times'), ' in the ', N('pluginSkills.runs', ps.runs), ' ', plural(ps.runs, 'run', 'runs'), ' with the plugin.');
  box.append(ag);
  const pt = payloadText();
  if (pt) box.append(pt);
}

function joinCodes(list, path) {
  const out = [];
  (list || []).forEach((t, i) => {
    if (i) out.push(', ');
    out.push(el('code', {}, N(path + '.' + i, t)));
  });
  return out;
}

const letter = (i) => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String.fromCharCode(65 + Math.floor(i / 26) - 1) : '');

/** The per question grid: one row per question, one group of tiles per wording, keyed by letter. */
function grid(scope) {
  const p = part(scope);
  // Only wordings with a count row in this arm: a wording listed but not run here gets no empty column.
  const counted = new Set(((p.firstSearch || {}).byCondition || []).map((r) => r.condition));
  const ids = p.conditions.map((c) => c.id).filter((id) => !p.firstSearch || counted.has(id));
  const box = el('div', { class: 'grid' });
  const key = el('p', { class: 'gkey' });
  ids.forEach((id, i) => key.append(el('span', { class: 'kk' }, el('b', {}, letter(i)), ' ', labelOf(scope, id))));
  box.append(key);
  let unrun = 0;
  D.classes.forEach((k) => {
    const qs = p.perQuestion.map((q, qi) => [q, qi]).filter(([q]) => q.class === k.id);
    const ran = qs.filter(([q]) => ids.some((c) => (q.picks[c] || []).length > 0));
    unrun += qs.length - ran.length;
    if (!ran.length) return;
    box.append(el('h3', { class: 'kindh' }, classLabel(k.id)));
    ran.forEach(([q, qi]) => {
      const picks = el('div', { class: 'picks' });
      const said = [];
      ids.forEach((c, ci) => {
        const ss = slots(q.picks[c] || [], get(D, repeatsPath(scope)));
        const tiles = el('span', { class: 'tiles', 'aria-hidden': 'true', 'data-set': 'grid', 'data-scope': scope, 'data-cond': c });
        ss.forEach((s) => tiles.append(tile(s)));
        picks.append(el('span', { class: 'grp' }, el('b', {}, letter(ci)), tiles));
        said.push(letter(ci) + ': ' + ss.map((s) => STATE_TEXT[s].toLowerCase()).join(', '));
      });
      picks.append(el('span', { class: 'sr' }, said.join('. ') + '.'));
      box.append(el('div', { class: 'qrow' },
        el('div', { class: 'qt' }, el('span', { class: 'qid' }, N(pre(scope) + 'perQuestion.' + qi + '.id', q.id)), N(pre(scope) + 'perQuestion.' + qi + '.text', q.text)),
        picks));
    });
  });
  if (unrun > 0) box.append(el('p', { class: 'unrun' }, C('unrunQuestions', [scope], unrun), ' ', plural(unrun, 'question has', 'questions have'), ' no runs yet.'));
  box.append(el('p', { class: 'note' }, 'Tiles are in repeat order, with the same colors as at the top. A faint empty square is a slot with no valid run.'));
  box.append(el('p', { class: 'rerun' }, 'For a rerun, the wording ids: ', ids.map((id, i) => [i ? ', ' : '', letter(i), ' ', el('code', {}, id)])));
  return box;
}

function renderEveryRun() {
  const host = document.getElementById('grid');
  const scopes = ['', ...(D.arms || []).map((_, i) => 'arms.' + i)];
  for (const scope of scopes) {
    const runs = scope === '' ? N('meta.runsValid', D.meta.runsValid) : N(scope + '.runsValid', part(scope).runsValid);
    host.append(el('details', { class: 'fold' }, el('summary', {}, titleOf(scope), ': ', runs, ' runs'), grid(scope)));
  }
}

function renderWordings() {
  const box = document.getElementById('wordings');
  const shipped = D.conditions.find((c) => c.id === 'shipped');
  const sameTools = (c) => shipped && JSON.stringify(c.tools) === JSON.stringify(shipped.tools);
  D.conditions.forEach((c, ci) => {
    const p = 'conditions.' + ci;
    const inner = [];
    const owners = new Set();
    inner.push(el('p', { class: 'src' }, c.hosted ? 'Exa\'s hosted connector, version ' : 'Exa\'s installable package, version ', N(p + '.serverVersion', c.serverVersion), '.'));
    const block = (title, owner, body) => {
      owners.add(owner);
      inner.push(el('p', { class: 'bt' }, title, ' ', el('span', { class: 'own ' + owner }, owner === 'exa' ? 'Exa\'s own text' : 'written for this test')), body);
    };
    const tools = el('pre', { class: 'desc' });
    (c.tools || []).forEach((t, ti) => {
      if (ti) tools.append('\n\n');
      tools.append(N(p + '.tools.' + ti + '.name', t.name), '\n', N(p + '.tools.' + ti + '.description', t.description));
    });
    if ((c.tools || []).length) block('Tool names and descriptions', c.hosted || sameTools(c) ? 'exa' : 'ours', tools);
    if (c.instructions) block('Standing instructions from the server', c.hosted ? 'exa' : 'ours', el('pre', { class: 'desc' }, N(p + '.instructions', c.instructions)));
    if ((c.skills || []).length) {
      const sk = el('pre', { class: 'desc' });
      c.skills.forEach((s, si) => {
        if (si) sk.append('\n\n');
        sk.append(N(p + '.skills.' + si + '.name', s.name), '\n', N(p + '.skills.' + si + '.description', s.description));
      });
      block('Skills listed to the agent', 'exa', sk);
    }
    if (c.projectLine) block('Line in the project\'s CLAUDE.md', 'ours', el('pre', { class: 'desc' }, N(p + '.projectLine', c.projectLine)));
    inner.push(el('p', { class: 'rerun' }, 'Id for a rerun: ', el('code', {}, c.id)));
    const tags = [...owners].map((o) => el('span', { class: 'own ' + o }, o === 'exa' ? 'Exa\'s own text' : 'written for this test'));
    box.append(el('details', { class: 'fold wording' }, el('summary', {}, el('span', { class: 'sk' }, N(p + '.label', c.label)), ' ', tags), inner));
  });
}

main();
