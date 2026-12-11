// Renders the results page from data.json. Every number on the page comes from that file.
// Each number or data string sits in a span with data-path (a path into data.json) or
// data-calc (a value counted from it), so tools/check_page.mjs can compare the page to the file.
'use strict';

// SITE ADDRESS: the repository link. Change it here if the repository name changes.
const REPO_URL = 'https://github.com/CodedVibesX/agentpick';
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

/** How a value is printed. tools/check_page.mjs holds the same rules. */
function fmt(v, how) {
  if (v == null) return 'n/a';
  if (how === 'pct') return Math.round(v * 100) + '%';
  if (how === 'int') return Math.round(v).toLocaleString('en-US');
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
function C(name, args, value) {
  return el('span', { 'data-calc': name, 'data-args': JSON.stringify(args) }, fmt(value));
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

/** One limit comes with counts: the runs touched when the Exa account of the test ran out of credits. */
function renderLimits() {
  const li = document.getElementById('limit-credits');
  const m = D.meta;
  if (!li || !(m.totalInvalid > 0 || m.totalRefusedAfterPick > 0)) return;
  li.hidden = false;
  li.append('The Exa account of this test ran out of credits late in the evening, and Exa refused calls from then on. ',
    N('meta.totalInvalid', m.totalInvalid), ' ', plural(m.totalInvalid, 'run was', 'runs were'), ' dropped because a refusal came before the pick or inside a whole session. In ',
    N('meta.totalRefusedAfterPick', m.totalRefusedAfterPick), ' more the refusal came after the pick, so the pick counts.');
}

function renderHero() {
  const h = D.headline;
  const scope = h.scope || '';
  const rows = h.rows;
  const lede = document.getElementById('lede');
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (rows.length > 1 && first.condition === 'hosted' && last.condition === 'hostedline' && first.decided > 0) {
    // the plain sentence for the rows the published report leads with
    lede.append('With Exa\'s hosted connector installed in Claude Code, the agent called Exa in its first search turn in ',
      N('headline.rows.0.exaAny', first.exaAny), ' of ', N('headline.rows.0.decided', first.decided), ' runs that searched. With one line added to the project\'s CLAUDE.md: ',
      N('headline.rows.' + (rows.length - 1) + '.exaAny', last.exaAny), ' of ', N('headline.rows.' + (rows.length - 1) + '.decided', last.decided), '.');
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
      ? el('div', { class: 'big' }, 'Exa in ', el('span', { class: 'k' }, N(p + '.exaAny', r.exaAny)), ' of ', N(p + '.decided', r.decided), ' ', plural(r.decided, 'run', 'runs'), ' that searched')
      : el('div', { class: 'big' }, r.runs > 0 ? 'No run searched' : 'Not run yet');
    const sub = r.decided > 0 ? el('div', { class: 'sub' }, aloneNext(r, p)) : null;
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
  const tag = el('span', { class: 'own ' + owner }, owner === 'exa' ? 'Exa\'s own text' : 'written for this test');
  return [el('div', { class: 'brow' }, el('span', { class: 'bt' }, label, ' ', tag), copyButton(p, label.textContent || label, textPath)), p];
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
    list.append(el('li', {}, titleOf(s), ': named kinds ', named, quick, '.'));
  }
  if (list.children.length) {
    sec.append(el('p', { class: 'note' }, 'The same wording in the other arms. Named kinds are the kinds the line names: every kind but quick facts.'), list);
  }
}

/* ---------- 3. Who says it, and what it says ---------- */

function cellCount(scope, id) {
  const x = id ? rowOf(scope, id) : null;
  if (!x || x.r.runs === 0) return [el('span', { class: 'kn none' }, 'not run')];
  if (x.r.decided === 0) return [el('span', { class: 'kn none' }, 'no search call')];
  return [el('span', { class: 'kn' }, N(x.p + '.exaAny', x.r.exaAny), ' of ', N(x.p + '.decided', x.r.decided)), el('span', { class: 'ka' }, N(x.p + '.exa', x.r.exa), ' alone')];
}

function renderPlaces() {
  const g = D.grid;
  const sec = document.getElementById('places');
  if (!g) { sec.hidden = true; return; }
  const scopes = [D.headline.scope || '', ''].filter((s, i, a) => a.indexOf(s) === i);
  for (const scope of scopes) {
    const box = el('div', { class: 'pgrid' });
    box.append(el('div', { class: 'prow phead' }, el('span', {}, ''), g.places.map((pl, pi) => el('span', { class: 'ph' }, N('grid.places.' + pi + '.label', pl.label), el('span', { class: 'who' }, N('grid.places.' + pi + '.who', pl.who))))));
    g.texts.forEach((t, ti) => {
      box.append(el('div', { class: 'prow' },
        el('span', { class: 'pt' }, N('grid.texts.' + ti + '.label', t.label)),
        g.places.map((pl, pi) => el('span', { class: 'pc' + (pl.id === 'project' ? ' withline' : '') }, el('span', { class: 'pl' }, N('grid.places.' + pi + '.label', pl.label)), cellCount(scope, (g.cells[pl.id] || {})[t.id])))));
    });
    sec.append(el('h3', {}, titleOf(scope)), box);
  }
  sec.append(el('p', { class: 'note' }, 'A cell reads: runs in which Exa was called in the first search turn, of the runs that searched, and how many of those called Exa alone.'));
  g.texts.forEach((t, ti) => {
    const lbl = el('span', { class: 'tl' }, N('grid.texts.' + ti + '.label', t.label));
    sec.append(...copyBlock(lbl, 'ours', 'grid.texts.' + ti + '.text', t.text));
  });
}

/* ---------- 4. Next to, or instead of ---------- */

const PARTS = ['exa', 'both', 'builtin', 'none'];

function bar(r, p) {
  const b = el('div', { class: 'bar', 'aria-hidden': 'true', 'data-row': p });
  if (r.runs > 0) for (const s of PARTS) if (r[s] > 0) b.append(el('span', { class: 'b-' + s, 'data-k': s, style: 'width:' + (r[s] / r.runs) * 100 + '%' }));
  return b;
}

/** One row per wording of an arm: a bar in four parts and the counts in words. */
function countRows(scope, opts) {
  const p = part(scope);
  const box = el('div', { class: 'crows' + (opts && opts.compact ? ' compact' : '') });
  p.firstSearch.byCondition.forEach((r, i) => {
    const rp = pre(scope) + 'firstSearch.byCondition.' + i;
    let txt;
    if (r.runs === 0) txt = el('span', { class: 'main' }, 'Not run yet');
    else if (r.decided === 0) txt = el('span', { class: 'main' }, 'No search call in any run');
    else {
      txt = [
        el('span', { class: 'main' }, 'Exa in ', el('b', { class: 'k' }, N(rp + '.exaAny', r.exaAny)), ' of ', N(rp + '.decided', r.decided), ' ', plural(r.decided, 'run', 'runs'), ' that searched'),
        el('span', { class: 'sub' }, N(rp + '.exa', r.exa), ' alone, ', N(rp + '.both', r.both), ' next to the built in search, ', N(rp + '.builtin', r.builtin), ' built in alone, ', N(rp + '.none', r.none), ' with no search call, of ', N(rp + '.runs', r.runs), ' ', plural(r.runs, 'run', 'runs'), '.'),
        r.interval ? el('span', { class: 'sub' }, ' 95% interval ', N(rp + '.interval.0', r.interval[0], 'pct'), ' to ', N(rp + '.interval.1', r.interval[1], 'pct'), ', counting each question once.') : null,
      ];
    }
    box.append(el('div', { class: 'crow' }, el('div', { class: 'cl' }, labelOf(scope, r.condition)), bar(r, rp), el('div', { class: 'ct' }, txt)));
  });
  return box;
}

function barLegend() {
  return el('ul', { class: 'legend barkey', 'aria-label': 'Bar parts' },
    PARTS.map((s) => el('li', {}, el('span', { class: 'sw b-' + s, 'aria-hidden': 'true' }), s === 'both' ? 'Both at once' : STATE_TEXT[s])));
}

function toolSearchText(scope) {
  const ts = part(scope).toolSearch;
  if (!ts) return null;
  const fr = ts.firstRequest || {};
  const p = pre(scope) + 'toolSearch';
  return el('p', { class: 'note' }, 'In this tool set the agent sees only tool names until it loads one. ', N(p + '.withToolSearch', ts.withToolSearch), ' of ', N(p + '.runs', ts.runs), ' runs used that loading step. Its first request asked by name for a built in tool alone in ',
    N(p + '.firstRequest.builtInByName', fr.builtInByName), ', for a built in tool and an Exa tool together in ', N(p + '.firstRequest.both', fr.both), ', for an Exa tool alone in ', N(p + '.firstRequest.connectorByName', fr.connectorByName),
    fr.otherByName != null ? [', for some other tool in ', N(p + '.firstRequest.otherByName', fr.otherByName)] : null, ', and used keywords in ', N(p + '.firstRequest.byKeyword', fr.byKeyword), '.');
}

function renderNextTo() {
  const sec = document.getElementById('nextto');
  sec.append(barLegend());
  const scopes = [D.headline.scope || '', ''].filter((s, i, a) => a.indexOf(s) === i);
  for (const scope of scopes) sec.append(el('h3', {}, titleOf(scope)), toolSearchText(scope), countRows(scope));
  const pl = D.payload;
  if (pl && pl.builtin && pl.exa) {
    sec.append(el('p', { class: 'note payload' },
      'Text returned by a first search call, median: ', N('payload.builtin.medianChars', pl.builtin.medianChars, 'int'), ' characters from the built in search (', N('payload.builtin.calls', pl.builtin.calls), ' calls), ',
      N('payload.exa.medianChars', pl.exa.medianChars, 'int'), ' from Exa (', N('payload.exa.calls', pl.exa.calls), ' calls).'));
  }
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
  box.append(el('p', { class: 'lead' }, 'The first call is not the whole session. These sessions were left to finish, and every call was counted.'),
    el('p', { class: 'note' }, N('full.runsValid', f.runsValid), ' sessions.', f.model ? [' Model ', el('code', {}, N('full.model', f.model)), '.'] : null));
  const byc = f.byCondition || [];
  if (byc.length) {
    const list = el('div', { class: 'crows', id: 'fullrows' });
    byc.forEach((r, i) => {
      const p = 'full.byCondition.' + i;
      const ca = r.calls || {};
      const as = r.answerSources || {};
      const fs1 = r.firstSearch;
      const b = el('div', { class: 'bar', 'aria-hidden': 'true' });
      if (r.sessions > 0) {
        b.append(el('span', { class: 'b-exa', style: 'width:' + (r.sessionsUsingExa / r.sessions) * 100 + '%' }));
        b.append(el('span', { class: 'b-builtin', style: 'width:' + (1 - r.sessionsUsingExa / r.sessions) * 100 + '%' }));
      }
      const first = fs1 && fs1.decided > 0
        ? [' In the first search turn: ', N(p + '.firstSearch.exaAny', fs1.exaAny), ' of ', N(p + '.firstSearch.decided', fs1.decided), ' (', N(p + '.firstSearch.exa', fs1.exa), ' alone).']
        : null;
      list.append(el('div', { class: 'crow fullrow' },
        el('div', { class: 'cl' }, N(p + '.label', r.label)),
        b,
        el('div', { class: 'ct' },
          r.sessions > 0
            ? el('span', { class: 'main' }, 'Used Exa at any point: ', el('b', { class: 'k' }, N(p + '.sessionsUsingExa', r.sessionsUsingExa)), ' of ', N(p + '.sessions', r.sessions), ' sessions.')
            : el('span', { class: 'main' }, 'No whole sessions yet'),
          el('span', { class: 'sub' }, first, ' Searches: ', N(p + '.calls.exaSearch', ca.exaSearch), ' Exa, ', N(p + '.calls.builtinSearch', ca.builtinSearch), ' built in. Answer links returned only by Exa: ', N(p + '.answerSources.fromExa', as.fromExa), ', only by built in: ', N(p + '.answerSources.fromBuiltin', as.fromBuiltin), '.'))));
    });
    box.append(list);
  } else {
    const u = f.sidesUsed || {};
    box.append(el('p', {}, 'The agent used Exa at any point in ', C('fullAnyExa', [], (u.both || 0) + (u.exaOnly || 0)), ' of ', N('full.runsValid', f.runsValid), ' sessions.'));
  }
  const u = f.sidesUsed || {};
  const a = f.answerSources || {};
  const calls = f.calls || {};
  const totals = el('details', { class: 'fold' }, el('summary', {}, 'All whole sessions together: ', N('full.runsValid', f.runsValid), ' sessions'));
  totals.append(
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
    box.append(el('details', { class: 'fold' }, el('summary', {}, 'Call order in each session: ', C('seqCount', [], f.sequences.length), ' sessions'),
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
    const a = part(scope);
    const diff = scope === 'replication' ? 'Same test on a second Claude model.'
      : a.toolset === 'default' ? 'Same test, but the agent has Claude Code\'s full default tool set instead of the web tools alone.'
        : 'Same test and tools, with a different set of questions.';
    host.append(el('details', { class: 'fold arm' },
      el('summary', {}, el('span', { class: 'sk' }, titleOf(scope))),
      el('p', {}, diff), armFacts(scope), toolSearchText(scope), countRows(scope, { compact: true })));
  }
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
      D.replication ? [', and ', el('code', {}, N('replication.model', D.replication.model)), ' as a second model'] : null, '. ', N('meta.login', m.login), '. Run on ', N('meta.runDate', m.runDate), '.'),
    el('p', {}, el('span', { class: 'k' }, 'Built in tools: '), joinCodes(m.builtInTools, 'meta.builtInTools'), '. They are never changed.'),
    el('p', {}, el('span', { class: 'k' }, 'Exa side: '), el('code', {}, N('meta.exaMcpServer', m.exaMcpServer)), ' installed from its package, tools ', joinCodes(m.exaTools, 'meta.exaTools'), '.',
      seen.length ? [' The hosted wordings use Exa\'s hosted connector, ', plural(seen.length, 'version ', 'versions '), vers, '.'] : null),
    el('p', {}, el('span', { class: 'k' }, 'Size: '), m.totalRuns != null ? [N('meta.totalRuns', m.totalRuns), ' valid runs in all arms. '] : null,
      'Main arm, ', N('title', D.title), ': ', N('meta.questionCount', m.questionCount), ' questions, ', C('conditionCount', [''], D.conditions.length), ' wordings, ', N('meta.repeats', m.repeats), ' ', plural(m.repeats, 'repeat', 'repeats'), ', ',
      N('meta.runsValid', m.runsValid), ' valid runs of ', N('meta.runsPlanned', m.runsPlanned), ' planned, ', N('meta.runsInvalid', m.runsInvalid), ' invalid.'),
  );
  (D.arms || []).forEach((a, i) => box.append(el('p', {}, el('span', { class: 'k' }, N('arms.' + i + '.title', a.title), ': '), [...armFacts('arms.' + i).childNodes])));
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
  const ids = p.conditions.map((c) => c.id);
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
    box.append(el('h4', {}, classLabel(k.id)));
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
