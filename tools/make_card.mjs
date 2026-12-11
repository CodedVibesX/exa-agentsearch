// Renders the share card docs/card.png (1200 by 630) from docs/data.json in the page's look,
// and writes docs/card.json with the numbers the picture shows, so that scripts/check_results.mjs
// can tell when the picture is older than the data.
// Usage: node tools/make_card.mjs [dataFile] [outFile]
// Needs Chrome (set CHROME_PATH when it is not in a usual place) and puppeteer-core, which is not a
// dependency of this repo: npm install --no-save puppeteer-core, or set PUPPETEER_CORE to its folder.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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
const rows = data.firstSearch.byCondition;
const plugin = rows.find((r) => r.condition === 'plugin');
const want = plugin && plugin.runs > 0 ? ['shipped', 'plugin', 'projectline'] : ['shipped', 'hosted', 'projectline'];
const ids = want.filter((id) => data.conditions.some((c) => c.id === id) && rows.some((r) => r.condition === id));

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/** One column per question, one tile per repeat, a gap between the kinds of question: the same grid as the page. */
function grid(id) {
  const groups = [];
  let last = null;
  for (const q of data.perQuestion) {
    if (!groups.length || q.class !== last) groups.push([]);
    last = q.class;
    const picks = q.picks[id] || [];
    const col = [];
    for (let r = 1; r <= data.meta.repeats; r++) {
      const pk = picks.find((p) => p.repeat === r);
      col.push(pk ? pk.search : 'missing');
    }
    groups[groups.length - 1].push(col);
  }
  return '<div class="grid">' + groups.map((g) => '<div class="grp" style="flex:' + g.length + ' 1 0">' + g.map((col) => '<div class="col">' + col.map((s) => '<i class="t ' + esc(s) + '"></i>').join('') + '</div>').join('') + '</div>').join('') + '</div>';
}

const shown = ids.map((id) => {
  const c = data.conditions.find((x) => x.id === id);
  const r = rows.find((x) => x.condition === id);
  return { condition: id, label: c.label, exa: r.exa, decided: r.decided };
});
const lines = shown.map((x) => {
  const count = x.decided > 0 ? 'Exa first in <b>' + x.exa + '</b> of ' + x.decided : 'No run searched yet';
  return '<div class="row"><div class="txt"><div class="lab">' + esc(x.label) + '</div><div class="big">' + count + '</div></div>' + grid(x.condition) + '</div>';
}).join('');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;700&display=swap">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; background: #f2f2f2; color: #0a0a0a; font-family: Geist, system-ui, "Segoe UI", sans-serif; }
  .card { box-sizing: border-box; width: 1200px; height: 630px; padding: 52px 64px 44px; display: flex; flex-direction: column; }
  h1 { font-size: 50px; line-height: 1.05; letter-spacing: -0.03em; margin: 0 0 34px; font-weight: 700; max-width: 22ch; }
  .rows { display: grid; gap: 24px; }
  .row { border-left: 4px solid #0a0a0a; padding-left: 18px; display: flex; align-items: center; justify-content: space-between; gap: 32px; }
  .txt { min-width: 0; }
  .lab { font-size: 20px; color: #4a4a4a; margin-bottom: 2px; }
  .big { font-size: 42px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; white-space: nowrap; }
  .big b { color: #1f40ed; }
  .grid { display: flex; gap: 14px; width: 440px; flex: none; }
  .grp { display: flex; gap: 4px; min-width: 0; }
  .col { display: flex; flex-direction: column; gap: 4px; flex: 1 1 0; min-width: 0; }
  .t { display: block; width: 100%; aspect-ratio: 1 / 1; border-radius: 2px; box-sizing: border-box; }
  .t.exa { background: #1f40ed; }
  .t.builtin { background: #5c5c5c; }
  .t.none { border: 1.5px solid #9a9a9a; }
  .t.missing { border: 1px solid #cfcfcf; }
  .foot { font-size: 18px; color: #4a4a4a; margin-top: auto; display: flex; gap: 22px; align-items: center; }
  .key { display: inline-flex; align-items: center; gap: 8px; }
  .key .t { width: 14px; height: 14px; }
</style></head><body><div class="card">
<h1>Two search tools, one agent. Which one does it reach for?</h1>
<div class="rows">${lines}</div>
<div class="foot"><span>A field test in Claude Code. One tile is one run: which search tool the agent called first.</span><span class="key"><i class="t exa"></i>Exa</span><span class="key"><i class="t builtin"></i>Built in</span></div>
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
  await page.setContent(html, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: outFile, clip: { x: 0, y: 0, width: 1200, height: 630 } });
} finally {
  await browser.close();
}
fs.writeFileSync(outFile.replace(/\.png$/, '.json'), JSON.stringify({ shows: shown.map((x) => ({ condition: x.condition, exa: x.exa, decided: x.decided })) }) + '\n');
console.log('Wrote ' + outFile + ' with ' + ids.join(', '));
