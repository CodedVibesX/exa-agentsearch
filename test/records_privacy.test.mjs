// Guard for the published claim "no text sent to a web tool is kept". Reads the real runs/ folder, read only.
// Sessions may be appending to runs/ while this runs, so an unfinished last line is skipped, never written to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RUNS = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'runs');

test('no record in runs/ keeps the text of a call to a web tool', { skip: !fs.existsSync(RUNS) && 'no runs folder' }, () => {
  const files = fs
    .readdirSync(RUNS, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(RUNS, d.name, 'records.jsonl'))
    .filter((f) => fs.existsSync(f));
  /** @type {string[]} */
  const found = [];
  let webCalls = 0;
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    const last = lines.map((l) => l.trim() !== '').lastIndexOf(true);
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        // a line still being written by a running session; any other broken line is a failure
        assert.equal(i, last, path.relative(RUNS, file) + ' line ' + (i + 1) + ' is not valid JSON');
        return;
      }
      for (const c of r.calls || []) {
        if (c.side !== 'builtin' && c.side !== 'exa') continue;
        webCalls++;
        if (typeof c.query === 'string' && c.query !== '') found.push(path.relative(RUNS, file).replace(/\\/g, '/') + ' line ' + (i + 1) + ' (' + c.tool + ')');
      }
    });
  }
  assert.deepEqual(found.slice(0, 20), [], found.length + ' web calls keep their query text');
  if (files.length) assert.ok(webCalls > 0, 'the guard read some web calls');
});
