// Renders the share card docs/card.png (1200 by 630) from docs/data.json in the page's look,
// and writes docs/card.json with the rows the picture shows, so that scripts/check_results.mjs
// can tell when the picture is older than the data.
// The card shows the rows that lead the page (data.headline), with the tile grids of the arm they come from.
// Usage: node tools/make_card.mjs [dataFile] [outFile]
// Needs Chrome (set CHROME_PATH when it is not in a usual place) and puppeteer-core, which is not a
// dependency of this repo: npm install --no-save puppeteer-core, or set PUPPETEER_CORE to its folder.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// SITE ADDRESS: the only place this file names the published address. Change it if the repository name changes.
const SITE = 'codedvibesx.github.io/exa-agentsearch';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataFile = process.argv[2] || path.join(here, '..', 'docs', 'data.json');
const outFile = process.argv[3] || path.join(here, '..', 'docs', 'card.png');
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

const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
if (!data.headline || !data.headline.rows.length) {
  console.error('The data file has no headline rows. Run the report first.');
  process.exit(1);
}
const scope = data.headline.scope || '';
const arm = scope ? scope.split('.').reduce((o, k) => o[k], data) : data;
const repeats = scope ? arm.repeats : data.meta.repeats;
const rows = data.headline.rows;

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const num = (n) => Number(n).toLocaleString('en-US');
const used = new Set();

/** One column per question, one tile per repeat, a gap between the kinds of question: the same grid as the page. */
function grid(id) {
  const groups = [];
  let last = null;
  for (const q of arm.perQuestion || []) {
    if (!groups.length || q.class !== last) groups.push([]);
    last = q.class;
    const picks = q.picks[id] || [];
    const col = [];
    for (let r = 1; r <= repeats; r++) {
      const pk = picks.find((p) => p.repeat === r);
      const s = pk ? pk.search : 'missing';
      used.add(s);
      col.push(s);
    }
    groups[groups.length - 1].push(col);
  }
  return '<div class="grid">' + groups.map((g) => '<div class="grp" style="flex:' + g.length + ' 1 0">' + g.map((col) => '<div class="col">' + col.map((s) => '<i class="t ' + esc(s) + '"></i>').join('') + '</div>').join('') + '</div>').join('') + '</div>';
}

const SHORT = { quick: 'quick facts', conditions: 'with conditions', find: 'lists' };
const kinds = [];
for (const q of arm.perQuestion || []) { if (!kinds.length || kinds[kinds.length - 1][0] !== q.class) kinds.push([q.class, 0]); kinds[kinds.length - 1][1]++; }
const glabels = '<div class="gl">' + kinds.map(([k, n]) => '<span style="flex:' + n + ' 1 0">' + esc(SHORT[k] || (data.classes.find((c) => c.id === k) || { label: k }).label) + '</span>').join('') + '</div>';
const lines = rows.map((r, i) => {
  const count = r.decided > 0 ? 'Exa in <b>' + num(r.exaAny) + '</b> of ' + num(r.decided) : r.runs > 0 ? 'No run searched' : 'Not run yet';
  return '<div class="row"><div class="txt"><div class="lab">' + esc(r.label) + '</div><div class="big">' + count + '</div></div><div class="gw">' + (i === 0 ? glabels : '') + grid(r.condition) + '</div></div>';
}).join('');

// The reason, when the data has it: what the agent asked the tool search step for first.
const w = data.headline.why;
const why = w && w.runs > 0 ? 'The agent sees tool names only. In the rows without the line it asked for its own search by name in ' + esc(num(w.builtInAloneByName)) + ' of ' + esc(num(w.runs)) + ' runs.' : '';

const KEY = [['exa', 'Exa alone'], ['both', 'Both at once'], ['builtin', 'Built in alone'], ['none', 'No search call'], ['missing', 'No valid run yet']];
const legend = KEY.filter(([s]) => used.has(s)).map(([s, t]) => '<span class="key"><i class="t ' + s + '"></i>' + t + '</span>').join('');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;700&display=swap">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; background: #f2f2f2; color: #0a0a0a; font-family: Geist, system-ui, "Segoe UI", sans-serif; }
  .card { box-sizing: border-box; width: 1200px; height: 630px; padding: 48px 64px 40px; display: flex; flex-direction: column; }
  h1 { font-size: 54px; line-height: 1.02; letter-spacing: -0.035em; margin: 0 0 30px; font-weight: 700; }
  .rows { display: grid; gap: 26px; }
  .gw { width: 500px; flex: none; }
  .gl { display: flex; gap: 14px; font-size: 15px; color: #4a4a4a; margin-bottom: 6px; }
  .gl span { min-width: 0; white-space: nowrap; }
  .row { border-left: 4px solid #0a0a0a; padding-left: 18px; display: flex; align-items: end; justify-content: space-between; gap: 32px; }
  .txt { min-width: 0; }
  .lab { font-size: 19px; color: #4a4a4a; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 520px; }
  .big { font-size: 40px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; white-space: nowrap; }
  .big b { color: #1f40ed; }
  .grid { display: flex; gap: 14px; width: 500px; }
  .grp { display: flex; gap: 3px; min-width: 0; }
  .col { display: flex; flex-direction: column; gap: 3px; flex: 1 1 0; min-width: 0; }
  .t { display: block; width: 100%; aspect-ratio: 1 / 1; border-radius: 2px; box-sizing: border-box; }
  .t.exa { background: #1f40ed; }
  /* Both at once: the same diagonal stripes as on the page (tiles, bars, legends). */
  .t.both { background: repeating-linear-gradient(135deg, #1f40ed 0 3px, #888888 3px 6px); }
  .t.builtin { background: #888888; }
  .t.none { border: 2px solid #767676; }
  .t.missing { border: 1px solid #cfcfcf; }
  .legend { margin-top: auto; display: flex; gap: 26px; font-size: 18px; color: #4a4a4a; }
  .key { display: inline-flex; align-items: center; gap: 8px; }
  .key .t { width: 16px; height: 16px; }
  .foot { font-size: 16px; color: #4a4a4a; margin-top: 12px; padding-top: 12px; border-top: 1px solid #cfcfcf; display: flex; justify-content: space-between; align-items: end; gap: 24px; }
  .foot .why { display: block; color: #0a0a0a; font-weight: 500; font-size: 18px; margin-bottom: 2px; }
  .foot .site { white-space: nowrap; }
</style></head><body><div class="card">
<h1>Installed is not the same as called.</h1>
<div class="rows">${lines}</div>
<div class="legend"><span>One tile is one run:</span>${legend}</div>
<div class="foot"><span>${why ? '<span class="why">' + why + '</span>' : ''}${esc(data.headline.title)}. Exa in the first search turn, of the runs that searched.</span><span class="site">${esc(SITE)}</span></div>
</div></body></html>`;

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core');
} catch {
  console.error('This tool needs puppeteer-core, which is not a dependency of this repo. Run: npm install --no-save puppeteer-core');
  console.error('Or set PUPPETEER_CORE to a folder that already holds it.');
  process.exit(2);
}
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  await page.setContent(html, { waitUntil: 'load', timeout: 60000 });
  const font = await page.evaluate(() => Promise.race([document.fonts.ready.then(() => document.fonts.check('700 40px Geist')), new Promise((r) => setTimeout(() => r(false), 15000))]));
  if (!font) console.error('Warning: the Geist font did not load; the card uses a fallback font.');
  const over = await page.evaluate(() => document.querySelector('.card').scrollHeight > 630);
  if (over) console.error('Warning: the card content is taller than 630px.');
  await page.screenshot({ path: outFile, clip: { x: 0, y: 0, width: 1200, height: 630 } });
} finally {
  await browser.close();
}
fs.writeFileSync(outFile.replace(/\.png$/, '.json'), JSON.stringify({ scope: data.headline.scope, shows: rows.map((r) => ({ condition: r.condition, exaAny: r.exaAny, decided: r.decided })) }) + '\n');
console.log('Wrote ' + outFile + ' with ' + rows.map((r) => r.condition).join(', ') + ' from ' + (scope || 'the main arm'));
