// Renders the results page from data.json. Every number on the page comes from that file.
// Each number or data string sits in a span with data-path (a path into data.json) or
// data-calc (a value counted from it), so tools/check_page.mjs can compare the page to the file.
'use strict';

const REPO_URL = 'https://github.com/CodedVibesX/agentpick';
const DATA_URL = 'data.json';

// Wordings the hero shows as tile strips, when they exist in the data.
// plugin replaces hosted once plugin has runs in the main data.
const HERO_IDS = ['shipped', 'hosted', 'projectline'];
const HERO_IDS_PLUGIN = ['shipped', 'plugin', 'projectline'];

/** The wordings the hero and the share card show. */
function heroIds(data) {
  const plugin = data.firstSearch.byCondition.find((r) => r.condition === 'plugin');
  const want = plugin && plugin.runs > 0 ? HERO_IDS_PLUGIN : HERO_IDS;
  const ids = want.filter((id) => data.conditions.some((c) => c.id === id));
  return ids.length ? ids : data.conditions.slice(0, 3).map((c) => c.id);
}
// Wordings whose texts written for this test get a copy button.
const COPY_IDS = ['when', 'instructions', 'projectline'];

const SIDE_TEXT = { exa: 'Exa first', builtin: 'Built in first', none: 'No search call', missing: 'No valid run' };
const KIND_TEXT = { quick: 'quick facts', conditions: 'questions with conditions', find: 'requests for a list of companies' };

/** Small element builder. */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

function fmt(v, how) {
  if (v == null) return 'n/a';
  if (how === 'pct') return Math.round(v * 100) + '%';
  return String(v);
}

/** A value taken straight from data.json, tagged with its path. */
function N(path, value, how) {
  return el('span', { 'data-path': path, 'data-fmt': how || 'raw' }, fmt(value, how));
}

/** A number counted from data.json, tagged with the name of the count and the part of the data it counts. */
function C(name, scope, value) {
  return el('span', { 'data-calc': name, 'data-scope': scope }, String(value));
}

function tile(side, extra) {
  return el('span', { class: 'tile ' + side + (extra ? ' ' + extra : ''), title: SIDE_TEXT[side] || '' });
}

const plural = (n, one, many) => (n === 1 ? one : many);

/** The tiles of one wording for one question, placed by repeat so a missing run leaves a gap. */
function slots(list, repeats) {
  const out = [];
  const n = Math.max(repeats || 0, ...list.map((p) => p.repeat || 0), list.length);
  for (let r = 1; r <= n; r++) {
    const pk = list.find((p) => p.repeat === r) || (list.every((p) => p.repeat == null) ? list[r - 1] : null);
    out.push(pk ? pk.search : 'missing');
  }
  return out;
}

async function main() {
  document.getElementById('repo-link').href = REPO_URL;
  let data;
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    data = await res.json();
  } catch (err) {
    document.getElementById('headline').append(el('p', { class: 'err' }, 'Could not load the data file: ' + err.message));
    return;
  }
  const ctx = {
    data,
    condLabel(id) {
      const i = data.conditions.findIndex((c) => c.id === id);
      return i < 0 ? el('span', {}, id) : N('conditions.' + i + '.label', data.conditions[i].label);
    },
    classLabel(id) {
      const i = data.classes.findIndex((c) => c.id === id);
      return i < 0 ? el('span', {}, id) : N('classes.' + i + '.label', data.classes[i].label);
    },
  };
  renderHero(ctx);
  renderTested(ctx);
  renderByClass(ctx);
  document.getElementById('grid').append(el('details', { class: 'fold' },
    el('summary', {}, 'Open the grid: ', N('meta.runsValid', data.meta.runsValid), ' runs on ', N('meta.questionCount', data.meta.questionCount), ' questions'),
    grid(data.perQuestion, data.conditions.map((c) => c.id), data.meta.repeats, 'perQuestion', '', ctx)));
  renderArms(ctx);
  renderWordings(ctx);
  if (data.full) renderFull(ctx);
  if (data.replication) renderReplication(ctx);
  document.body.setAttribute('data-ready', '1');
}

/** Count rows: one per wording, with a bar and the counts in words. */
function countRows(rows, prefix, labelFor, opts) {
  const box = el('div', { class: 'crows' + (opts && opts.compact ? ' compact' : '') });
  rows.forEach((r, i) => {
    const p = prefix + '.' + (opts && opts.offset != null ? opts.offset : i);
    const bar = el('div', { class: 'bar', 'aria-hidden': 'true' });
    if (r.runs > 0) for (const s of ['exa', 'builtin', 'none']) if (r[s] > 0) bar.append(el('span', { class: 'b-' + s, style: 'width:' + (r[s] / r.runs) * 100 + '%' }));
    const what = (opts && opts.web) ? 'web call' : 'search call';
    const main = r.decided > 0
      ? el('span', { class: 'main' }, 'Exa first in ', el('b', { class: 'k' }, N(p + '.exa', r.exa)), ' of ', N(p + '.decided', r.decided))
      : el('span', { class: 'main' }, r.runs > 0 ? 'No ' + what + ' in any run' : 'No runs yet');
    const sub = el('span', { class: 'sub' }, N(p + '.runs', r.runs), ' ', plural(r.runs, 'run', 'runs'), ': ', N(p + '.builtin', r.builtin), ' built in first, ', N(p + '.exa', r.exa), ' Exa first, ', N(p + '.none', r.none), ' no ', what, '.');
    const iv = r.intervalByQuestion && !(opts && opts.noInterval)
      ? el('span', { class: 'sub' }, ' Exa share ', N(p + '.exaShare', r.exaShare, 'pct'), ', 95% interval by question ', N(p + '.intervalByQuestion.0', r.intervalByQuestion[0], 'pct'), ' to ', N(p + '.intervalByQuestion.1', r.intervalByQuestion[1], 'pct'), '.')
      : null;
    box.append(el('div', { class: 'crow' }, el('div', { class: 'cl' }, labelFor(r.condition)), bar, el('div', { class: 'ct' }, main, ' ', sub, iv)));
  });
  return box;
}

function renderHero(ctx) {
  const { data } = ctx;
  const rows = data.firstSearch.byCondition;
  const head = document.getElementById('headline');
  const strip = document.getElementById('strip');
  const ids = heroIds(data);

  // The one animation: one tile per run slot for the hero wordings, filled in on load.
  let i = 0;
  ids.forEach((id) => {
    const idx = rows.findIndex((r) => r.condition === id);
    const r = rows[idx];
    const p = 'firstSearch.byCondition.' + idx;
    // One column per question, one tile per repeat; a gap separates the kinds of question.
    const tiles = el('div', { class: 'tiles byq', 'aria-hidden': 'true', 'data-cond': id, 'data-scope': '' });
    let group = null;
    let lastKind = null;
    for (const q of data.perQuestion) {
      if (!group || q.class !== lastKind) {
        group = el('span', { class: 'tgroup' });
        tiles.append(group);
        lastKind = q.class;
      }
      const col = el('span', { class: 'qcol' });
      for (const s of slots(q.picks[id] || [], data.meta.repeats)) {
        const t = tile(s);
        t.style.setProperty('--i', String(i++));
        col.append(t);
      }
      group.append(col);
      group.style.setProperty('--n', String(group.children.length));
    }
    const big = r && r.decided > 0
      ? el('div', { class: 'big' }, 'Exa first in ', el('span', { class: 'k' }, N(p + '.exa', r.exa)), ' of ', N(p + '.decided', r.decided), ' ', plural(r.decided, 'run', 'runs'), ' that searched')
      : el('div', { class: 'big' }, 'No run searched yet');
    const sr = r
      ? el('p', { class: 'sr' }, N(p + '.runs', r.runs), ' runs: ', N(p + '.exa', r.exa), ' Exa first, ', N(p + '.builtin', r.builtin), ' built in first, ', N(p + '.none', r.none), ' with no search call.')
      : null;
    strip.append(el('div', { class: 'srow' }, el('div', { class: 'who' }, ctx.condLabel(id)), big, tiles, sr));
  });

  // What the columns are, in words, and no legend entry for a state that no tile shows.
  const kinds = [];
  for (const q of data.perQuestion) if (kinds[kinds.length - 1] !== q.class) kinds.push(q.class);
  const kindText = kinds.map((k) => KIND_TEXT[k] || ((data.classes || []).find((c) => c.id === k) || { label: k }).label);
  const cap = document.getElementById('tilecap');
  if (cap && data.perQuestion.length) {
    cap.append('Each column is one question, asked ', N('meta.repeats', data.meta.repeats), ' ', plural(data.meta.repeats, 'time', 'times'), '.');
    if (kindText.length > 1) cap.append(' Left to right: ' + kindText.join(', ') + '.');
  }
  const gone = document.querySelector('.legend [data-side="missing"]');
  if (gone && !strip.querySelector('.tile.missing')) gone.remove();

  head.append(
    el('h2', { class: 'tight' }, 'All wordings'),
    el('p', { class: 'note' }, 'Which search tool the agent called first. A run that searched made at least one search call. Intervals are by question: whole questions are resampled, and where every question agreed, each question counts once.'),
    countRows(rows, 'firstSearch.byCondition', ctx.condLabel),
  );
  renderMeaning(ctx, head);
  if (data.firstWeb && data.firstWeb.byCondition && data.firstWeb.byCondition.length) {
    head.append(el('details', { class: 'fold' },
      el('summary', {}, 'When a page read counts too: ', contrast(data.firstWeb.byCondition, 'firstWeb.byCondition', ids, ctx)),
      el('p', { class: 'note' }, 'Which web tool of any kind came first. On quick facts the agent often reads a page it already knows instead of searching.'),
      table(['Wording', 'Built in first', 'Exa first', 'No web call'], data.firstWeb.byCondition.map((r, i) => {
        const p = 'firstWeb.byCondition.' + i;
        return [ctx.condLabel(r.condition), N(p + '.builtin', r.builtin), N(p + '.exa', r.exa), N(p + '.none', r.none)];
      }))));
  }
  const pl = data.payload;
  if (pl && pl.builtin && pl.exa) {
    head.append(el('p', { class: 'payload' },
      'Text returned by the first search call, median: ', N('payload.builtin.medianChars', pl.builtin.medianChars), ' characters from the built in search (', N('payload.builtin.calls', pl.builtin.calls), ' calls), ',
      N('payload.exa.medianChars', pl.exa.medianChars), ' from Exa (', N('payload.exa.calls', pl.exa.calls), ' calls).'));
  }
}

/**
 * A short summary for a folded table: Exa first counts for the first and last hero wordings.
 * @param rows a byCondition style array, or [row, index] pairs of one
 */
function contrast(rows, prefix, ids, ctx) {
  const pairs = rows.map((x, i) => (Array.isArray(x) ? x : [x, i]));
  const ends = [ids[0], ids[ids.length - 1]].filter((v, i, a) => a.indexOf(v) === i);
  const out = ['Exa first '];
  let n = 0;
  for (const id of ends) {
    const hit = pairs.find(([r]) => r.condition === id);
    if (!hit) continue;
    const [r, i] = hit;
    if (n++) out.push(', ');
    out.push(N(prefix + '.' + i + '.exa', r.exa), ' of ', N(prefix + '.' + i + '.decided', r.decided), ' ', el('code', {}, id));
  }
  return n ? out : ['open for every wording'];
}

/** What the numbers mean for Exa, then the one line a team can paste. */
function renderMeaning(ctx, head) {
  const { data } = ctx;
  const box = el('div', { class: 'meaning', id: 'meaning' },
    el('h3', {}, 'What this means'),
    el('ul', {},
      el('li', {}, 'Exa is paid by use. A connector that is installed but not called first earns less than it could.'),
      el('li', {}, 'In Claude Code\'s default tool set the agent sees tool names only until it loads a tool. A description cannot help there. Standing instructions and the project file can.'),
      el('li', {}, 'The fix that worked best is one line, and it only pulls in Exa where the line says to.')));
  const ci = data.conditions.findIndex((c) => c.id === 'projectline');
  if (ci >= 0 && data.conditions[ci].projectLine) {
    const pre = el('pre', { class: 'desc line' }, N('conditions.' + ci + '.projectLine', data.conditions[ci].projectLine));
    box.append(el('div', { class: 'brow' }, el('span', { class: 'bt' }, 'The line, for a project\'s CLAUDE.md ', el('span', { class: 'own ours' }, 'written for this test')), copyButton(pre, 'the project file line')), pre);
  }
  head.append(box);
}

function renderTested(ctx) {
  const { data } = ctx;
  const m = data.meta;
  const box = document.getElementById('tested');
  const hosted = data.conditions.map((c, i) => [c, i]).filter(([c]) => c.hosted);
  box.append(
    el('p', {}, el('span', { class: 'k' }, 'Agent: '), 'Claude Code ', N('meta.claudeCodeVersion', m.claudeCodeVersion), ', model ', el('code', {}, N('meta.model', m.model)), '. ', N('meta.login', m.login), '. Run on ', N('meta.runDate', m.runDate), '.'),
    el('p', {}, el('span', { class: 'k' }, 'Built in tools: '), ...joinCodes(m.builtInTools, 'meta.builtInTools'), '. They are never changed.'),
    el('p', {}, el('span', { class: 'k' }, 'Exa side: '), el('code', {}, N('meta.exaMcpServer', m.exaMcpServer)), ' installed from its package, tools ', ...joinCodes(m.exaTools, 'meta.exaTools'), '.',
      hosted.length ? [' The hosted wording uses Exa\'s hosted connector, version ', ...hosted.map(([c, i]) => N('conditions.' + i + '.serverVersion', c.serverVersion)), '.'] : null),
    el('p', {}, el('span', { class: 'k' }, 'Size: '), N('meta.questionCount', m.questionCount), ' questions, ', C('conditionCount', '', data.conditions.length), ' wordings, ', N('meta.repeats', m.repeats), ' ', plural(m.repeats, 'repeat', 'repeats'), '. ',
      N('meta.runsValid', m.runsValid), ' valid runs of ', N('meta.runsPlanned', m.runsPlanned), ' planned, ', N('meta.runsInvalid', m.runsInvalid), ' invalid.'),
  );
}

function joinCodes(list, path) {
  const out = [];
  (list || []).forEach((t, i) => {
    if (i) out.push(', ');
    out.push(el('code', {}, N(path + '.' + i, t)));
  });
  return out;
}

function renderByClass(ctx) {
  const { data } = ctx;
  const box = document.getElementById('byclass');
  const rows = data.firstSearch.byConditionAndClass;
  data.classes.forEach((k) => {
    const picked = rows.map((r, i) => [r, i]).filter(([r]) => r.class === k.id);
    if (!picked.length) return;
    const list = el('div', { class: 'crows compact' });
    // One row per wording, each keeping its own index in byConditionAndClass.
    picked.forEach(([r, i]) => list.append(countRows([r], 'firstSearch.byConditionAndClass', ctx.condLabel, { compact: true, noInterval: true, offset: i }).firstChild));
    box.append(el('details', { class: 'fold' },
      el('summary', {}, el('span', { class: 'sk' }, ctx.classLabel(k.id)), ' ', el('span', { class: 'sc' }, contrast(picked, 'firstSearch.byConditionAndClass', heroIds(data), ctx))),
      list));
  });
}

/** The per question grid: one row per question, one tile per wording and repeat. */
function grid(perQuestion, condIds, repeats, base, scope, ctx, armConds) {
  const box = el('div', { class: 'grid' });
  const key = el('p', { class: 'gkey' });
  condIds.forEach((id, i) => {
    if (i) key.append(' ');
    key.append(el('span', { class: 'kk' }, el('code', {}, id), ' ', armConds ? armConds(id) : ctx.condLabel(id)));
  });
  box.append(key);
  let unrun = 0;
  ctx.data.classes.forEach((k) => {
    const qs = perQuestion.map((q, qi) => [q, qi]).filter(([q]) => q.class === k.id);
    const ran = qs.filter(([q]) => condIds.some((c) => (q.picks[c] || []).length > 0));
    unrun += qs.length - ran.length;
    if (!ran.length) return;
    box.append(el('h3', {}, ctx.classLabel(k.id)));
    ran.forEach(([q, qi]) => {
      const picks = el('div', { class: 'picks' });
      const said = [];
      condIds.forEach((c) => {
        const ss = slots(q.picks[c] || [], repeats);
        const tiles = el('span', { class: 'tiles', 'aria-hidden': 'true', 'data-cond': c, 'data-scope': scope });
        ss.forEach((s) => tiles.append(tile(s)));
        picks.append(el('span', { class: 'grp' }, el('code', {}, c), tiles));
        said.push(c + ': ' + ss.map((s) => SIDE_TEXT[s].toLowerCase()).join(', '));
      });
      picks.append(el('span', { class: 'sr' }, said.join('. ') + '.'));
      box.append(el('div', { class: 'qrow' },
        el('div', { class: 'qt' }, el('span', { class: 'qid' }, N(base + '.' + qi + '.id', q.id)), N(base + '.' + qi + '.text', q.text)),
        picks));
    });
  });
  if (unrun > 0) box.append(el('p', { class: 'unrun' }, C('unrunQuestions', scope, unrun), ' ', plural(unrun, 'question has', 'questions have'), ' no runs yet.'));
  box.append(el('p', { class: 'note' }, 'Tiles are in repeat order. A faint empty square is a slot with no valid run.'));
  return box;
}

function renderArms(ctx) {
  const { data } = ctx;
  const host = document.getElementById('arms');
  (data.arms || []).forEach((a, ai) => {
    const p = 'arms.' + ai;
    const armLabel = (id) => {
      const i = a.conditions.findIndex((c) => c.id === id);
      return i < 0 ? el('span', {}, id) : N(p + '.conditions.' + i + '.label', a.conditions[i].label);
    };
    const diff = a.toolset === 'default'
      ? 'Same test, but the agent has Claude Code\'s full default tool set instead of the web tools alone.'
      : 'Same test and tools, with a different set of questions.';
    const sec = el('section', { 'aria-labelledby': 'h-arm-' + ai, class: 'arm' },
      el('p', { class: 'eyebrow' }, 'Another arm of the test'),
      el('h2', { id: 'h-arm-' + ai }, N(p + '.title', a.title)),
      el('p', {}, diff),
      el('p', { class: 'note' }, 'Questions from ', el('code', {}, N(p + '.questionsFile', a.questionsFile)), ': ', N(p + '.questionCount', a.questionCount), ' questions, ', C('conditionCount', p, a.conditions.length), ' wordings, ', N(p + '.repeats', a.repeats), ' ', plural(a.repeats, 'repeat', 'repeats'), ', model ', el('code', {}, N(p + '.model', a.model)), '. ', N(p + '.runsValid', a.runsValid), ' valid runs, ', N(p + '.runsInvalid', a.runsInvalid), ' invalid.'),
    );
    const ts = a.toolSearch;
    if (ts) {
      const fr = ts.firstRequest || {};
      sec.append(el('p', {}, 'In this tool set the agent sees only tool names until it loads one. ', N(p + '.toolSearch.withToolSearch', ts.withToolSearch), ' of ', N(p + '.toolSearch.runs', ts.runs), ' runs used that loading step. In ',
        N(p + '.toolSearch.firstRequest.builtInByName', fr.builtInByName), ' of them the first request asked for a built in tool by name, in ', N(p + '.toolSearch.firstRequest.connectorByName', fr.connectorByName), ' for an Exa tool by name, and in ', N(p + '.toolSearch.firstRequest.byKeyword', fr.byKeyword), ' by keyword.'));
    }
    const armIds = a.conditions.map((c) => c.id);
    sec.append(el('details', { class: 'fold' },
      el('summary', {}, el('span', { class: 'sk' }, 'Every wording'), ' ', el('span', { class: 'sc' }, contrast(a.firstSearch.byCondition, p + '.firstSearch.byCondition', armIds, ctx))),
      countRows(a.firstSearch.byCondition, p + '.firstSearch.byCondition', armLabel, { compact: true, noInterval: true })));
    sec.append(el('details', { class: 'fold' }, el('summary', {}, 'Every run in this arm: ', N(p + '.runsValid', a.runsValid), ' runs'), grid(a.perQuestion, a.conditions.map((c) => c.id), a.repeats, p + '.perQuestion', p, ctx, armLabel)));
    host.append(sec);
  });
}

function copyButton(pre, what) {
  const btn = el('button', { class: 'copy', type: 'button', 'aria-label': 'Copy ' + what }, 'Copy');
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

function renderWordings(ctx) {
  const { data } = ctx;
  const box = document.getElementById('wordings');
  const shipped = data.conditions.find((c) => c.id === 'shipped');
  const sameTools = (c) => shipped && JSON.stringify(c.tools) === JSON.stringify(shipped.tools);
  data.conditions.forEach((c, ci) => {
    const p = 'conditions.' + ci;
    const wrap = el('div', { class: 'wording' }, el('h3', {}, N(p + '.label', c.label), el('code', {}, c.id)));
    wrap.append(el('p', { class: 'src' }, c.hosted ? 'Exa\'s hosted connector, version ' : 'Exa\'s installable package, version ', N(p + '.serverVersion', c.serverVersion), '.'));
    // The texts written for this test that get a copy button stay open; every other text is folded.
    const block = (title, owner, pre, count) => {
      const ours = owner === 'ours';
      const tag = el('span', { class: 'own ' + owner }, ours ? 'written for this test' : 'Exa\'s own text');
      if (!ours || !COPY_IDS.includes(c.id)) {
        wrap.append(el('details', { class: 'fold small' }, el('summary', {}, title, ' ', tag, count ? [' ', count] : null), pre));
        return;
      }
      const headRow = el('div', { class: 'brow' }, el('span', { class: 'bt' }, title, ' ', tag));
      if (COPY_IDS.includes(c.id)) headRow.append(copyButton(pre, title.toLowerCase() + ' of ' + c.id));
      wrap.append(headRow, pre);
    };
    const tools = el('pre', { class: 'desc' });
    (c.tools || []).forEach((t, ti) => {
      if (ti) tools.append('\n\n');
      tools.append(N(p + '.tools.' + ti + '.name', t.name), '\n', N(p + '.tools.' + ti + '.description', t.description));
    });
    const nTools = (c.tools || []).length;
    block('Tool names and descriptions', c.hosted || sameTools(c) ? 'exa' : 'ours', tools, el('span', {}, C('toolCount', p, nTools), ' ', plural(nTools, 'tool', 'tools')));
    if (c.instructions) block('Standing instructions from the server', c.hosted ? 'exa' : 'ours', el('pre', { class: 'desc' }, N(p + '.instructions', c.instructions)));
    if ((c.skills || []).length) {
      const sk = el('pre', { class: 'desc' });
      c.skills.forEach((s, si) => {
        if (si) sk.append('\n\n');
        sk.append(N(p + '.skills.' + si + '.name', s.name), '\n', N(p + '.skills.' + si + '.description', s.description));
      });
      block('Skills listed to the agent', 'exa', sk, el('span', {}, C('skillCount', p, c.skills.length), ' ', plural(c.skills.length, 'skill', 'skills')));
    }
    if (c.projectLine) block('Line in the project\'s CLAUDE.md', 'ours', el('pre', { class: 'desc' }, N(p + '.projectLine', c.projectLine)));
    box.append(wrap);
  });
}

function seqTiles(seq) {
  const tiles = el('span', { class: 'tiles', 'aria-hidden': 'true' });
  for (const tok of String(seq || '').split(/\s+/).filter(Boolean)) {
    const side = tok[0] === 'E' ? 'exa' : 'builtin';
    const fetch = tok[1] === 'f';
    const t = tile(side, fetch ? 'fetch' : '');
    t.title = (side === 'exa' ? 'Exa' : 'Built in') + (fetch ? ' page read' : ' search');
    tiles.append(t);
  }
  return tiles;
}

function seqText(seq) {
  const toks = String(seq || '').split(/\s+/).filter(Boolean);
  if (!toks.length) return 'no web call';
  return toks.map((t) => (t[0] === 'E' ? 'Exa' : 'built in') + (t[1] === 'f' ? ' page read' : ' search')).join(', then ');
}

function table(head, rows) {
  const t = el('table', {},
    el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { class: i ? 'n' : null, scope: 'col' }, h)))),
    el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => (i ? el('td', { class: 'n' }, c) : el('th', { scope: 'row' }, c)))))));
  return el('div', { class: 'tablewrap' }, t);
}

function renderFull(ctx) {
  const f = ctx.data.full;
  document.getElementById('full').hidden = false;
  const box = document.getElementById('fullbody');
  const u = f.sidesUsed || {};
  const a = f.answerSources || {};
  const calls = f.calls || {};
  const conds = f.conditions || [];
  const wordList = [];
  conds.forEach((id, i) => { if (i) wordList.push(', '); wordList.push(ctx.condLabel(id)); });
  box.append(el('p', { class: 'note' }, N('full.runsValid', f.runsValid), ' sessions were left to finish their answer.',
    f.model ? [' Model ', el('code', {}, N('full.model', f.model)), '.'] : null,
    conds.length && !(f.byCondition || []).length ? [' ', plural(conds.length, 'Wording', 'Wordings'), ': ', ...wordList, '.'] : null));
  box.prepend(el('p', { class: 'lead' }, 'The first call is not the whole session. These sessions were left to finish, and every call was counted.'));
  const byc = f.byCondition || [];
  if (byc.length) {
    const list = el('div', { class: 'crows', id: 'fullrows' });
    byc.forEach((r, i) => {
      const p = 'full.byCondition.' + i;
      const ca = r.calls || {};
      const as = r.answerSources || {};
      const bar = el('div', { class: 'bar', 'aria-hidden': 'true' });
      if (r.sessions > 0) {
        bar.append(el('span', { class: 'b-exa', style: 'width:' + (r.sessionsUsingExa / r.sessions) * 100 + '%' }));
        bar.append(el('span', { class: 'b-builtin', style: 'width:' + (1 - r.sessionsUsingExa / r.sessions) * 100 + '%' }));
      }
      list.append(el('div', { class: 'crow fullrow' },
        el('div', { class: 'cl' }, N(p + '.label', r.label)),
        bar,
        el('div', { class: 'ct' },
          r.sessions > 0
            ? el('span', { class: 'main' }, 'Used an Exa tool at all: ', el('b', { class: 'k' }, N(p + '.sessionsUsingExa', r.sessionsUsingExa)), ' of ', N(p + '.sessions', r.sessions), ' sessions')
            : el('span', { class: 'main' }, 'No full sessions yet'),
          el('span', { class: 'sub' }, 'Searches: ', N(p + '.calls.exaSearch', ca.exaSearch), ' Exa, ', N(p + '.calls.builtinSearch', ca.builtinSearch), ' built in. Answer links returned only by Exa: ', N(p + '.answerSources.fromExa', as.fromExa), ', only by built in: ', N(p + '.answerSources.fromBuiltin', as.fromBuiltin), '.'))));
    });
    box.append(list);
  } else {
    const anyExa = (u.both || 0) + (u.exaOnly || 0);
    box.append(el('p', {}, 'The agent used any Exa tool at all in ', C('fullAnyExa', 'full', anyExa), ' of ', N('full.runsValid', f.runsValid), ' full sessions.'));
  }
  const totals = el('details', { class: 'fold' }, el('summary', {}, 'All full sessions together: ', N('full.runsValid', f.runsValid), ' sessions'));
  box.append(totals);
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
    totals.append(el('h3', {}, 'By kind of question'), table(['Kind', 'Sessions', 'Median web calls', 'Median seconds', 'Median cost, USD list price'],
      f.byClass.map((r, i) => [ctx.classLabel(r.class), N('full.byClass.' + i + '.runs', r.runs), N('full.byClass.' + i + '.medianCalls', r.medianCalls), N('full.byClass.' + i + '.medianSeconds', r.medianSeconds), N('full.byClass.' + i + '.medianCostUsd', r.medianCostUsd)])));
  }
  if ((f.sequences || []).length) {
    const list = el('div', {});
    f.sequences.forEach((s, i) => {
      const q = 'full.sequences.' + i;
      list.append(el('div', { class: 'seq' },
        el('span', { class: 'who' }, N(q + '.questionId', s.questionId), ' ', el('span', {}, s.condition), s.repeat != null ? [' r', N(q + '.repeat', s.repeat)] : null),
        seqTiles(s.sequence),
        el('span', { class: 'sr' }, seqText(s.sequence))));
    });
    box.append(el('details', { class: 'fold' }, el('summary', {}, 'Call order in each session: ', C('seqCount', 'full', f.sequences.length), ' sessions'),
      el('p', { class: 'note' }, 'Filled tile: a search. Outlined tile: a page read. Blue is Exa, gray is built in. The label is question, wording and repeat.'),
      list));
  }
}

function renderReplication(ctx) {
  const r = ctx.data.replication;
  document.getElementById('replication').hidden = false;
  const box = document.getElementById('repbody');
  const conds = r.conditions || [];
  const label = (id) => {
    const i = conds.findIndex((c) => c.id === id);
    return i < 0 ? ctx.condLabel(id) : N('replication.conditions.' + i + '.label', conds[i].label);
  };
  box.append(
    el('p', { class: 'note' }, 'The same first call test on model ', el('code', {}, N('replication.model', r.model)), r.repeats ? [', ', N('replication.repeats', r.repeats), ' ', plural(r.repeats, 'repeat', 'repeats')] : null, ': ', N('replication.runsValid', r.runsValid), ' valid runs, ', N('replication.runsInvalid', r.runsInvalid), ' invalid.'),
    countRows((r.firstSearch && r.firstSearch.byCondition) || [], 'replication.firstSearch.byCondition', label),
  );
}

main();
