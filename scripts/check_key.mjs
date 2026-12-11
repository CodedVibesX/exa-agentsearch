// Checks that an Exa API key is present in .env and works, with one small search.
// Prints only a status line. The key itself is never printed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');

export function loadKey() {
  if (process.env.EXA_API_KEY) return process.env.EXA_API_KEY.trim();
  if (!fs.existsSync(envPath)) return '';
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    if (line.slice(0, eq).trim() === 'EXA_API_KEY') return line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const key = loadKey();
  if (!key) {
    console.log('KEY MISSING: put the key after EXA_API_KEY= in .env');
    process.exit(2);
  }
  const started = Date.now();
  const res = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({ query: 'Exa search API documentation', numResults: 1 }),
  });
  const ms = Date.now() - started;
  if (!res.ok) {
    console.log('KEY REJECTED: status ' + res.status + ' after ' + ms + ' ms');
    process.exit(3);
  }
  const body = /** @type {any} */ (await res.json());
  const n = Array.isArray(body.results) ? body.results.length : 0;
  const cost = body.costDollars && body.costDollars.total != null ? body.costDollars.total : 'not reported';
  console.log('KEY WORKS: ' + n + ' result in ' + ms + ' ms, cost reported: ' + cost + ', key length ' + key.length);
}
