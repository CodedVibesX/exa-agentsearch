// Checks the results page against its data file in headless Chrome.
// Usage: node tools/check_page.mjs <port> [dataFile] [--shots]
//   port      a static server serving docs/, for example: npx http-server docs -p 4291 -c-1
//   dataFile  the JSON the server serves as data.json (default: docs/data.json)
//   --shots   save full page pictures to shots/phone.png and shots/desktop.png (not published)
// Needs Chrome (set CHROME_PATH when it is not in a usual place) and puppeteer-core, which is not a
// dependency of this repo: npm install --no-save puppeteer-core, or set PUPPETEER_CORE to its folder.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const port = Number(args[0]);
if (!port) {
  console.error('Usage: node tools/check_page.mjs <port> [dataFile] [--shots]');
  process.exit(2);
}
const dataFile = args[1] && !args[1].startsWith('--') ? path.resolve(args[1]) : path.join(here, '..', 'docs', 'data.json');
const shots = args.includes('--shots');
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

const get = (obj, p) => p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const fmt = (v, how) => (v == null ? 'n/a' : how === 'pct' ? Math.round(v * 100) + '%' : String(v));

// Counted values, by name and by the part of the data they count ('' is the main test, 'arms.0' an arm).
const part = (scope) => (scope ? get(data, scope) : data);
const calc = {
  conditionCount: (scope) => part(scope).conditions.length,
  unrunQuestions: (scope) => {
    const p = part(scope);
    return p.perQuestion.filter((q) => p.conditions.every((c) => !(q.picks[c.id] || []).length)).length;
  },
  toolCount: (scope) => (part(scope).tools || []).length,
  skillCount: (scope) => (part(scope).skills || []).length,
  fullAnyExa: () => (data.full.sidesUsed.both || 0) + (data.full.sidesUsed.exaOnly || 0),
  seqCount: () => data.full.sequences.length,
};
const lineCond = data.conditions.find((x) => x.id === 'projectline' && x.projectLine);
// Every tile set to check against its table: the hero strips and each per question grid.
const tileTargets = [['#strip .tiles', ''], ['.grid .tiles[data-scope=""]', '']];
(data.arms || []).forEach((a, i) => tileTargets.push(['.grid .tiles[data-scope="arms.' + i + '"]', 'arms.' + i]));

// Digits allowed in page copy that is not data: the interval level only.
const ALLOWED_DIGITS = ['95%'];

const problems = [];
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
try {
  for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1280, 900]]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('requestfailed', (r) => errs.push('failed: ' + r.url() + ' ' + (r.failure() || {}).errorText));
    page.on('response', (r) => { if (r.status() >= 400) errs.push('http ' + r.status() + ': ' + r.url()); });
    await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle0' });
    await page.waitForSelector('body[data-ready]', { timeout: 10000 });

    const facts = await page.evaluate((targets) => {
      const nums = [...document.querySelectorAll('[data-path]')].map((e) => ({ path: e.dataset.path, how: e.dataset.fmt, text: e.textContent }));
      const calcs = [...document.querySelectorAll('[data-calc]')].map((e) => ({ name: e.dataset.calc, scope: e.dataset.scope || '', text: e.textContent }));
      const tiles = targets.map(([sel, scope]) => {
        const by = {};
        for (const t of document.querySelectorAll(sel)) {
          const o = (by[t.dataset.cond] = by[t.dataset.cond] || { exa: 0, builtin: 0, none: 0 });
          for (const k of Object.keys(o)) o[k] += t.querySelectorAll('.tile.' + k).length;
        }
        return { sel, scope, by };
      });
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll('[data-path],[data-calc],script').forEach((e) => e.remove());
      const copyText = clone.textContent;
      // Visible copy for the dash scan: leave out data strings and code.
      const clone2 = document.body.cloneNode(true);
      clone2.querySelectorAll('[data-path],code,pre,script').forEach((e) => e.remove());
      return {
        nums, calcs, tiles, copyText, dashText: clone2.textContent,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        fullShown: !document.getElementById('full').hidden,
        repShown: !document.getElementById('replication').hidden,
        armSections: document.querySelectorAll('section.arm').length,
        copyButtons: document.querySelectorAll('button.copy').length,
        meaning: !!document.getElementById('meaning'),
        fullRows: document.querySelectorAll('#fullrows .fullrow').length,
        fullBeforeTested: (() => { const f = document.getElementById('full'); const t = document.getElementById('h-tested'); return !!(f && t && (f.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); })(),
        meaningCopy: document.querySelectorAll('#meaning button.copy').length,
        meaningItems: document.querySelectorAll('#meaning li').length,
        height: document.documentElement.scrollHeight,
        heroStrips: [...document.querySelectorAll('#strip .tiles')].map((t) => t.dataset.cond),
        allWordingsTop: Math.round(document.getElementById('headline').getBoundingClientRect().top + scrollY),
      };
    }, tileTargets);

    let checked = 0;
    for (const n of facts.nums) {
      const want = fmt(get(data, n.path), n.how);
      if (get(data, n.path) === undefined) problems.push(name + ': path not in data ' + n.path);
      else if (n.text !== want) problems.push(name + ': ' + n.path + ' shows "' + n.text + '", data says "' + want + '"');
      checked++;
    }
    for (const c of facts.calcs) {
      const want = calc[c.name] ? String(calc[c.name](c.scope)) : '?';
      if (want !== c.text) problems.push(name + ': count ' + c.name + ' (' + (c.scope || 'main') + ') shows ' + c.text + ', expected ' + want);
      checked++;
    }
    let tileSets = 0;
    for (const t of facts.tiles) {
      for (const r of part(t.scope).firstSearch.byCondition) {
        const s = t.by[r.condition];
        if (!s && t.sel.startsWith('#strip')) continue; // the hero shows only some wordings
        tileSets++;
        for (const k of ['exa', 'builtin', 'none']) if (!s || s[k] !== r[k]) problems.push(name + ': ' + t.sel + ' ' + r.condition + ' has ' + (s ? s[k] : 'no') + ' ' + k + ' tiles, table says ' + r[k]);
      }
    }
    if (data.full && (data.full.byCondition || []).length !== facts.fullRows) problems.push(name + ': ' + facts.fullRows + ' full session rows for ' + (data.full.byCondition || []).length + ' wordings');
    if (!facts.fullBeforeTested) problems.push(name + ': full sessions does not come before what was tested');
    if (!facts.meaning || facts.meaningItems !== 3) problems.push(name + ': the what this means block is missing or incomplete');
    if (lineCond && facts.meaningCopy !== 1) problems.push(name + ': the project line in the meaning block has no copy button');
    const pluginRow = data.firstSearch.byCondition.find((r) => r.condition === 'plugin');
    const wantHero = (pluginRow && pluginRow.runs > 0 ? ['shipped', 'plugin', 'projectline'] : ['shipped', 'hosted', 'projectline']).filter((id) => data.conditions.some((x) => x.id === id));
    if (wantHero.length && facts.heroStrips.join() !== wantHero.join()) problems.push(name + ': hero strips are ' + facts.heroStrips.join() + ', expected ' + wantHero.join());
    if (facts.armSections !== (data.arms || []).length) problems.push(name + ': ' + facts.armSections + ' arm sections for ' + (data.arms || []).length + ' arms');
    let stray = facts.copyText;
    for (const a of ALLOWED_DIGITS) stray = stray.split(a).join('');
    const digits = stray.match(/[^\s]*\d[^\s]*/g);
    if (digits) problems.push(name + ': digits typed into page copy: ' + digits.join(' '));
    if (/[\u2013\u2014]/.test(facts.dashText)) problems.push(name + ': em or en dash in visible copy');
    const hy = facts.dashText.match(/[A-Za-z]+-[A-Za-z]+/g);
    if (hy) problems.push(name + ': hyphen between words: ' + hy.join(' '));
    if (facts.overflow > 0) problems.push(name + ': page overflows sideways by ' + facts.overflow + 'px');
    if (facts.fullShown !== (data.full != null)) problems.push(name + ': full section shown=' + facts.fullShown + ' but data.full ' + (data.full ? 'is set' : 'is null'));
    if (facts.repShown !== (data.replication != null)) problems.push(name + ': replication section shown=' + facts.repShown + ' but data.replication ' + (data.replication ? 'is set' : 'is null'));
    problems.push(...errs.map((e) => name + ': ' + e));
    console.log(name + ' ' + width + 'px: ' + checked + ' values compared, ' + tileSets + ' tile sets matched to tables, ' + facts.armSections + ' arm sections, ' + facts.copyButtons + ' copy buttons, hero ' + facts.heroStrips.join('/') + ', height ' + facts.height + 'px, all wordings at ' + facts.allWordingsTop + 'px, overflow ' + facts.overflow + 'px, full ' + (facts.fullShown ? 'shown' : 'hidden') + ', replication ' + (facts.repShown ? 'shown' : 'hidden') + ', network or console errors ' + errs.length);

    if (shots) {
      fs.mkdirSync(path.join(here, '..', 'shots'), { recursive: true });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.screenshot({ path: path.join(here, '..', 'shots', name + '.png'), fullPage: true });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
if (problems.length) {
  console.log('FAIL ' + problems.length + ' problem(s):');
  for (const p of problems.slice(0, 40)) console.log('  ' + p);
  process.exit(1);
}
console.log('PASS');
