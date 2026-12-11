// Checks the results page against its data file in headless Chrome, on a phone and a laptop screen.
// Usage: node tools/check_page.mjs <port> [dataFile] [--base /path/] [--shots]
//   port      a static server serving docs/, for example: npx http-server docs -p 4291 -c-1
//   dataFile  the JSON the server serves as data.json (default: docs/data.json)
//   --base    the folder the page is served from (default: /), to test a subfolder address
//   --shots   save full page pictures to shots/phone.png and shots/desktop.png, and first screens to
//             shots/phone-top.png and shots/desktop-top.png (not published; SHOTS_DIR picks another folder)
// Needs Chrome (set CHROME_PATH when it is not in a usual place) and puppeteer-core, which is not a
// dependency of this repo: npm install --no-save puppeteer-core, or set PUPPETEER_CORE to its folder.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const args = process.argv.slice(2);
const port = Number(args[0]);
if (!port) {
  console.error('Usage: node tools/check_page.mjs <port> [dataFile] [--base /path/] [--shots]');
  process.exit(2);
}
const bi = args.indexOf('--base');
const base = bi >= 0 ? args[bi + 1] : '/';
const dataFile = args[1] && !args[1].startsWith('--') ? path.resolve(args[1]) : path.join(root, 'docs', 'data.json');
const shots = args.includes('--shots');
const shotDir = process.env.SHOTS_DIR || path.join(root, 'shots');
const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core');
} catch {
  console.error('This tool needs puppeteer-core, which is not a dependency of this repo. Run: npm install --no-save puppeteer-core');
  console.error('Or set PUPPETEER_CORE to a folder that already holds it.');
  process.exit(2);
}
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error('Chrome was not found. Set CHROME_PATH to its program file.');
  process.exit(2);
}

const get = (obj, p) => (p === '' ? obj : p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj));
// The same printing rules as docs/app.js.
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

// Counted values, by name. A scope is '' for the main arm, 'arms.N' for another arm, 'replication' for the second model.
const part = (scope) => get(data, scope);
const calc = {
  conditionCount: (scope) => part(scope).conditions.length,
  unrunQuestions: (scope) => {
    const p = part(scope);
    return p.perQuestion.filter((q) => p.conditions.every((c) => !(q.picks[c.id] || []).length)).length;
  },
  seqCount: () => data.full.sequences.length,
  fullAnyExa: () => (data.full.sidesUsed.both || 0) + (data.full.sidesUsed.exaOnly || 0),
  kindSum: (scope, cond, which, field) => part(scope).firstSearch.byConditionAndClass
    .filter((r) => r.condition === cond && (which === 'quick' ? r.class === 'quick' : r.class !== 'quick'))
    .reduce((n, r) => n + (r[field] || 0), 0),
};

// Every list of wordings in the data, for the label and id checks.
const condLists = [data.conditions, ...(data.arms || []).map((a) => a.conditions), (data.replication || {}).conditions || [], (data.full || {}).byCondition || [], (data.headline || {}).rows || []];
const ids = [...new Set(condLists.flat().map((c) => c.id || c.condition))];
const labelIdPairs = condLists.flat().map((c) => [c.label, c.id || c.condition]).filter(([l]) => l);
// Ids that are not plain English words: none of them may stand in reader copy outside a rerun note or code.
const ENGLISH = new Set(['shipped', 'hosted', 'plugin', 'neutral', 'short', 'when', 'instructions', 'first', 'always', 'prefer', 'full']);
const oddIds = ids.filter((id) => !ENGLISH.has(id));

// The two commands in "Run it yourself" must equal the README's.
const readme = fs.existsSync(path.join(root, 'README.md')) ? fs.readFileSync(path.join(root, 'README.md'), 'utf8') : '';
const readmeCmds = readme.split(/\r?\n/).filter((l) => /^node src\/(runner|report)\.mjs /.test(l.trim())).map((l) => l.trim());

// Digits allowed in page copy that is not data: the interval level only.
const ALLOWED_DIGITS = ['95%'];
const SCREENS = [['phone', 390, 844], ['desktop', 1280, 800]];

const problems = [];
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
try {
  for (const [name, width, height] of SCREENS) {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('requestfailed', (r) => errs.push('failed: ' + r.url() + ' ' + (r.failure() || {}).errorText));
    page.on('response', (r) => { if (r.status() >= 400) errs.push('http ' + r.status() + ': ' + r.url()); });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.goto('http://127.0.0.1:' + port + base, { waitUntil: 'networkidle0' });
    await page.waitForSelector('body[data-ready]', { timeout: 10000 });
    await page.evaluate(() => document.fonts.ready);

    const facts = await page.evaluate(() => {
      const nums = [...document.querySelectorAll('[data-path]')].map((e) => ({ path: e.dataset.path, how: e.dataset.fmt, text: e.textContent }));
      const calcs = [...document.querySelectorAll('[data-calc]')].map((e) => ({ name: e.dataset.calc, args: JSON.parse(e.dataset.args || '[]'), text: e.textContent }));
      const tiles = [...document.querySelectorAll('.tiles[data-set][data-cond]')].map((t) => {
        const o = { set: t.dataset.set, scope: t.dataset.scope || '', cond: t.dataset.cond };
        for (const k of ['exa', 'both', 'builtin', 'none', 'missing']) o[k] = t.querySelectorAll('.tile.' + k).length;
        return o;
      });
      const bars = [...document.querySelectorAll('.bar[data-row]')].map((b) => ({ row: b.dataset.row, parts: [...b.children].map((s) => ({ k: s.dataset.k, w: parseFloat(s.style.width) })) }));
      const copies = [...document.querySelectorAll('button.copy')].map((b) => {
        const brow = b.closest('.brow');
        const pre = brow && brow.nextElementSibling && brow.nextElementSibling.tagName === 'PRE' ? brow.nextElementSibling : null;
        return { path: b.dataset.copyPath, label: b.getAttribute('aria-label') || '', text: pre ? pre.textContent : null };
      });
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll('[data-path],[data-calc],script').forEach((e) => e.remove());
      const copyText = clone.textContent;
      // Visible copy for the dash scan: leave out data strings and code.
      const clone2 = document.body.cloneNode(true);
      clone2.querySelectorAll('[data-path],code,pre,script').forEach((e) => e.remove());
      // Reader copy for the id scan: leave out rerun notes, code and texts.
      const clone3 = document.body.cloneNode(true);
      clone3.querySelectorAll('.rerun,code,pre,script').forEach((e) => e.remove());
      const codeIds = [...document.querySelectorAll('code')].filter((c) => !c.closest('.rerun') && !c.closest('.steps')).map((c) => c.textContent.trim());
      const order = ['strip', 'line', 'places', 'nextto', 'full', 'arms', 'h-tested', 'grid', 'wordings'].map((id) => document.getElementById(id));
      const inOrder = order.every((e, i) => e && (i === 0 || (order[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)));
      const meta = (sel) => { const m = document.querySelector(sel); return m ? m.getAttribute('content') : null; };
      return {
        nums, calcs, tiles, bars, copies, copyText, dashText: clone2.textContent, readerText: clone3.textContent, fullText: document.body.textContent, codeIds, inOrder,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        fullShown: !document.getElementById('full').hidden,
        repFolds: [...document.querySelectorAll('details.arm')].length,
        fullRows: document.querySelectorAll('#fullrows .fullrow').length,
        height: document.documentElement.scrollHeight,
        heroConds: [...document.querySelectorAll('#strip .tiles')].map((t) => t.dataset.cond),
        heroRects: [...document.querySelectorAll('#strip .srow')].map((r) => { const b = r.getBoundingClientRect(); return [Math.round(b.top + scrollY), Math.round(b.bottom + scrollY)]; }),
        heroMissing: document.querySelectorAll('#strip .tile.missing').length,
        legendMissing: !!document.querySelector('#legend [data-state="missing"]'),
        ogImage: meta('meta[property="og:image"]'), twImage: meta('meta[name="twitter:image"]'), ogUrl: meta('meta[property="og:url"]'),
        steps: [...document.querySelectorAll('.steps code')].map((c) => c.textContent.trim()),
        readMarks: document.querySelectorAll('.seq .tile.read').length,
        readLegend: document.querySelectorAll('#fullbody .legend .tile.read').length,
      };
    });

    let checked = 0;
    for (const n of facts.nums) {
      const v = get(data, n.path);
      if (v === undefined) problems.push(name + ': path not in data ' + n.path);
      else if (n.text !== fmt(v, n.how)) problems.push(name + ': ' + n.path + ' shows "' + n.text + '", data says "' + fmt(v, n.how) + '"');
      checked++;
    }
    for (const c of facts.calcs) {
      const want = calc[c.name] ? fmt(calc[c.name](...c.args)) : '?';
      if (want !== c.text) problems.push(name + ': count ' + c.name + ' ' + JSON.stringify(c.args) + ' shows ' + c.text + ', expected ' + want);
      checked++;
    }

    // Tiles: every set of tiles against the count row of its arm.
    const sums = {};
    for (const t of facts.tiles) {
      const key = t.set + '|' + t.scope + '|' + t.cond;
      const s = (sums[key] = sums[key] || { set: t.set, scope: t.scope, cond: t.cond, exa: 0, both: 0, builtin: 0, none: 0 });
      for (const k of ['exa', 'both', 'builtin', 'none']) s[k] += t[k];
    }
    let tileSets = 0;
    for (const s of Object.values(sums)) {
      const r = (part(s.scope).firstSearch.byCondition || []).find((x) => x.condition === s.cond);
      tileSets++;
      if (!r) { problems.push(name + ': tiles for ' + s.cond + ' in ' + (s.scope || 'main') + ' have no count row'); continue; }
      for (const k of ['exa', 'both', 'builtin', 'none']) if (s[k] !== r[k]) problems.push(name + ': ' + s.set + ' tiles ' + s.cond + ' (' + (s.scope || 'main') + ') show ' + s[k] + ' ' + k + ', table says ' + r[k]);
    }
    for (const scope of ['', ...(data.arms || []).map((_, i) => 'arms.' + i)]) {
      for (const r of part(scope).firstSearch.byCondition) if (r.runs > 0 && !sums['grid|' + scope + '|' + r.condition]) problems.push(name + ': every run grid has no tiles for ' + r.condition + ' in ' + (scope || 'main'));
    }
    // The hero: the headline rows, in order, with tiles from the arm the headline names, and counts equal to that arm's.
    if (data.headline) {
      const h = data.headline;
      if (facts.heroConds.join() !== h.rows.map((r) => r.condition).join()) problems.push(name + ': hero strips are ' + facts.heroConds.join() + ', headline says ' + h.rows.map((r) => r.condition).join());
      for (const r of h.rows) {
        const a = part(h.scope || '').firstSearch.byCondition.find((x) => x.condition === r.condition);
        if (!a) problems.push(name + ': headline row ' + r.condition + ' is not in ' + (h.scope || 'main'));
        else for (const k of ['runs', 'decided', 'exaAny', 'exa', 'both', 'builtin', 'none']) if (a[k] !== r[k]) problems.push(name + ': headline ' + r.condition + ' ' + k + ' ' + r[k] + ' differs from its arm, ' + a[k]);
        if (!sums['hero|' + (h.scope || '') + '|' + r.condition]) problems.push(name + ': hero tiles for ' + r.condition + ' do not come from ' + (h.scope || 'main'));
      }
    }
    if (facts.legendMissing !== facts.heroMissing > 0) problems.push(name + ': the legend ' + (facts.legendMissing ? 'names' : 'leaves out') + ' "no valid run yet" and the hero has ' + facts.heroMissing + ' such tiles');

    // Bars in four parts: each part's width is its share of the runs.
    let barParts = 0;
    for (const b of facts.bars) {
      const r = get(data, b.row);
      if (!r) { problems.push(name + ': bar row not in data ' + b.row); continue; }
      for (const k of ['exa', 'both', 'builtin', 'none']) {
        const seg = b.parts.find((x) => x.k === k);
        const want = r.runs > 0 ? (r[k] / r.runs) * 100 : 0;
        const got = seg ? seg.w : 0;
        if (Math.abs(got - want) > 0.01) problems.push(name + ': bar ' + b.row + ' part ' + k + ' is ' + got.toFixed(2) + '%, data gives ' + want.toFixed(2) + '%');
        barParts++;
      }
    }

    // Copy buttons: each copies exactly a text from the data, and its spoken label keeps CLAUDE.md as written.
    const grid = data.grid;
    const wantCopies = grid ? grid.texts.length + (grid.texts.some((t) => t.id === 'first') ? 1 : 0) : 0;
    if (facts.copies.length !== wantCopies) problems.push(name + ': ' + facts.copies.length + ' copy buttons, expected ' + wantCopies);
    for (const c of facts.copies) {
      const v = c.path ? get(data, c.path) : undefined;
      if (typeof v !== 'string') problems.push(name + ': copy button "' + c.label + '" names no text in the data');
      else if (c.text !== v) problems.push(name + ': copy button "' + c.label + '" would copy text that differs from ' + c.path);
      if (/claude\.md/i.test(c.label) && !c.label.includes('CLAUDE.md')) problems.push(name + ': copy button label changes the case of CLAUDE.md: ' + c.label);
      if (!/^Copy: \S/.test(c.label)) problems.push(name + ': copy button label is not built from its visible label: ' + c.label);
    }

    // Rendered text: run together values, labels run into ids, ids in reader copy.
    const runOn = facts.fullText.match(/\d+(\.\d+){3,}/g);
    if (runOn) problems.push(name + ': version numbers run together: ' + runOn.join(' '));
    for (const [l, id] of labelIdPairs) if (facts.fullText.includes(l + id) || facts.fullText.includes(l + ' ' + id)) problems.push(name + ': a label runs into its id: ' + l + id);
    for (const c of facts.codeIds) if (ids.includes(c)) problems.push(name + ': a wording id stands in reader copy: ' + c);
    for (const id of oddIds) if (new RegExp('\\b' + id + '\\b').test(facts.readerText)) problems.push(name + ': the wording id ' + id + ' stands in reader copy');

    let stray = facts.copyText;
    for (const a of ALLOWED_DIGITS) stray = stray.split(a).join('');
    const digits = stray.match(/[^\s]*\d[^\s]*/g);
    if (digits) problems.push(name + ': digits typed into page copy: ' + digits.join(' '));
    if (/[\u2013\u2014]/.test(facts.dashText)) problems.push(name + ': em or en dash in visible copy');
    const hy = facts.dashText.match(/[A-Za-z]+-[A-Za-z]+/g);
    if (hy) problems.push(name + ': hyphen between words: ' + hy.join(' '));

    if (!facts.inOrder) problems.push(name + ': sections are out of order (hero, the one line, who says it, next to, whole sessions, other arms, what was tested, every run, texts)');
    if (facts.overflow > 0) problems.push(name + ': page overflows sideways by ' + facts.overflow + 'px');
    if (facts.fullShown !== (data.full != null)) problems.push(name + ': whole sessions shown=' + facts.fullShown + ' but data.full ' + (data.full ? 'is set' : 'is null'));
    if (data.full && (data.full.byCondition || []).length !== facts.fullRows) problems.push(name + ': ' + facts.fullRows + ' whole session rows for ' + (data.full.byCondition || []).length + ' wordings');
    if (data.full && (data.full.sequences || []).some((s) => /f/.test(s.sequence))) {
      if (facts.readLegend !== 2) problems.push(name + ': the call orders have no legend entry for a page read');
    }
    const wantFolds = (data.arms || []).length - (data.headline && data.headline.scope ? 1 : 0) + (data.replication ? 1 : 0);
    if (facts.repFolds !== wantFolds) problems.push(name + ': ' + facts.repFolds + ' folds under other arms, expected ' + wantFolds);
    for (const [k, v] of [['og:image', facts.ogImage], ['twitter:image', facts.twImage], ['og:url', facts.ogUrl]]) if (!v || !v.startsWith('https://')) problems.push(name + ': ' + k + ' is not an absolute https address: ' + v);
    for (const cmd of readmeCmds) if (!facts.steps.includes(cmd)) problems.push(name + ': run it yourself lacks the README command: ' + cmd);

    // The first screen: all hero strips on a laptop, the start of the third on a phone.
    const rects = facts.heroRects;
    if (name === 'desktop' && rects.some(([, b]) => b > height)) problems.push(name + ': a hero strip ends below the first screen: ' + JSON.stringify(rects));
    if (name === 'phone' && rects.length >= 3 && rects[2][0] >= height) problems.push(name + ': the third hero strip starts below the first screen at ' + rects[2][0] + 'px');

    problems.push(...errs.map((e) => name + ': ' + e));
    console.log(name + ' ' + width + 'x' + height + ': ' + checked + ' values compared, ' + tileSets + ' tile sets matched to tables, ' + barParts + ' bar parts, ' + facts.copies.length + ' copy buttons, hero ' + facts.heroConds.join('/') + ' at ' + rects.map(([t, b]) => t + '..' + b).join(' ') + 'px, height ' + facts.height + 'px, overflow ' + facts.overflow + 'px, errors ' + errs.length);

    if (shots) {
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, name + '-top.png') });
      await page.screenshot({ path: path.join(shotDir, name + '.png'), fullPage: true });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
if (problems.length) {
  console.log('FAIL ' + problems.length + ' problem(s):');
  const uniq = [...new Set(problems)];
  for (const p of uniq.slice(0, 60)) console.log('  ' + p);
  if (uniq.length > 60) console.log('  and ' + (uniq.length - 60) + ' more');
  process.exit(1);
}
console.log('PASS');
