// @ts-check
// Shared paths and the Exa key loader. The key is read from the environment or from .env and is never printed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @returns {string} the Exa API key, or an empty string when none is set */
export function loadExaKey() {
  if (process.env.EXA_API_KEY) return process.env.EXA_API_KEY.trim();
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return '';
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    if (line.slice(0, eq).trim() === 'EXA_API_KEY') {
      return line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  return '';
}

/** @returns {string} absolute path of the official Exa MCP server entry file (stdio transport) */
export function officialServerPath() {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('exa-mcp-server/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin['exa-mcp-server'];
  return path.join(path.dirname(pkgPath), bin);
}

/** @returns {string} the installed version of the official Exa MCP server */
export function officialServerVersion() {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('exa-mcp-server/package.json');
  return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
}
