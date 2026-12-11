#!/usr/bin/env node
// Asks Exa's hosted server what it shows an agent in each way this test reached it, and in the ways a
// customer reaches it, then says which of them are the same.
//
// Usage: node scripts/compare_hosted.mjs [--write]
//
// It makes no search and spends no credits: it only reads the server's version, its standing
// instructions and its tool list. With --write it stores the answer in conditions/hosted_compare.json.
// It prints names, sizes and fingerprints, never the key.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, loadExaKey } from '../src/env.mjs';

const BASE = 'https://mcp.exa.ai/mcp';

/** The ways the server is reached. `key` says whether the request carries the key. */
const WAYS = [
  { id: 'nokey', what: 'The bare address with no key and no sign in', url: BASE, key: false },
  { id: 'key', what: 'The bare address with a key (conditions hostedfull, hostedfullline)', url: BASE, key: true },
  { id: 'keytwo', what: 'With a key, tool list cut to search and page reader (conditions hosted, plugin, hostedline)', url: BASE + '?tools=web_search_exa,web_fetch_exa', key: true },
  { id: 'pluginused', what: 'The plugin address this test used, with a key (conditions pluginfull, pluginfullline)', url: BASE + '?client=agent-plugin', key: true },
  { id: 'pluginclaude', what: "The address in the plugin's Claude Code manifest, with a key", url: BASE + '?client=claude-code-plugin', key: true, extra: { 'x-exa-source': 'claude-code-plugin' } },
  { id: 'pluginnokey', what: "The address in the plugin's Claude Code manifest, with no key and no sign in", url: BASE + '?client=claude-code-plugin', key: false, extra: { 'x-exa-source': 'claude-code-plugin' } },
];

/** @param {unknown} v @returns {string} */
const print = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 12);

/** Sorts the keys of an object, at every depth, so that two equal objects print the same. @param {any} v @returns {any} */
function sorted(v) {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
  return v;
}

/**
 * @param {{ id: string, what: string, url: string, key: boolean, extra?: Record<string, string> }} way
 * @returns {Promise<any>}
 */
async function ask(way) {
  /** @type {Record<string, string>} */
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(way.extra || {}) };
  if (way.key) headers['x-api-key'] = loadExaKey();
  /** @param {Response} res @returns {Promise<any>} */
  const read = async (res) => {
    const text = await res.text();
    const line = text.split(/\n/).find((l) => l.startsWith('data:')) || text;
    return JSON.parse(line.replace(/^data:\s*/, ''));
  };
  const first = await fetch(way.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agentpick', version: '0.1.0' } } }) });
  if (!first.ok) return { id: way.id, what: way.what, status: first.status, asksForSignIn: Boolean(first.headers.get('www-authenticate')) };
  const session = first.headers.get('mcp-session-id');
  const init = await read(first);
  const h2 = session ? { ...headers, 'mcp-session-id': session } : headers;
  await fetch(way.url, { method: 'POST', headers: h2, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  const list = await read(await fetch(way.url, { method: 'POST', headers: h2, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) }));
  const tools = (list.result && list.result.tools) || [];
  const instructions = init.result && typeof init.result.instructions === 'string' ? init.result.instructions : '';
  return {
    id: way.id,
    what: way.what,
    status: first.status,
    version: (init.result && init.result.serverInfo && init.result.serverInfo.version) || '',
    instructionsChars: instructions.length,
    instructionsPrint: print(instructions),
    tools: tools.map((/** @type {any} */ t) => ({ name: t.name, descriptionChars: String(t.description || '').length, print: print(sorted(t)) })),
  };
}

/** Two answers show the agent the same thing when the instructions and every tool, schema included, are equal. @param {any} a @param {any} b */
function same(a, b) {
  if (!a || !b || !a.tools || !b.tools) return false;
  return a.instructionsPrint === b.instructionsPrint && JSON.stringify(a.tools) === JSON.stringify(b.tools);
}

/** @type {any[]} */
const answers = [];
for (const way of WAYS) {
  if (way.key && !loadExaKey()) {
    answers.push({ id: way.id, what: way.what, status: 0, note: 'no key in .env, not asked' });
    continue;
  }
  try {
    answers.push(await ask(way));
  } catch (e) {
    answers.push({ id: way.id, what: way.what, status: 0, note: String(/** @type {any} */ (e).message || e).slice(0, 120) });
  }
}
/** @param {string} id */
const by = (id) => answers.find((a) => a.id === id);
const out = {
  readAt: new Date().toISOString(),
  note: 'What the hosted server shows an agent, by the way it is reached. A fingerprint covers the whole text of the instructions, or a whole tool with its description and input schema. Equal fingerprints mean equal text.',
  answers,
  same: {
    noKeyAndTheTwoToolListOfThisTest: same(by('nokey'), by('keytwo')),
    keyAndThePluginAddressThisTestUsed: same(by('key'), by('pluginused')),
    thePluginAddressThisTestUsedAndTheOneInTheClaudeCodeManifest: same(by('pluginused'), by('pluginclaude')),
  },
};
for (const a of answers) {
  const tools = a.tools ? a.tools.map((/** @type {any} */ t) => t.name).join(', ') : '';
  console.log(a.id.padEnd(13) + ' HTTP ' + a.status + (a.version ? ', version ' + a.version : '') + (a.tools ? ', ' + a.tools.length + ' tools: ' + tools + ', instructions ' + a.instructionsChars + ' characters (' + a.instructionsPrint + ')' : '') + (a.asksForSignIn ? ', asks for a sign in' : '') + (a.note ? ', ' + a.note : ''));
}
console.log(JSON.stringify(out.same, null, 1));
if (process.argv.includes('--write')) {
  const file = path.join(ROOT, 'conditions', 'hosted_compare.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  console.log('Wrote ' + path.relative(ROOT, file).replace(/\\/g, '/'));
}
