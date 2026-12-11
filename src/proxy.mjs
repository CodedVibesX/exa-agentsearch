// @ts-check
// Wording proxy for the official Exa MCP server.
//
// It starts the official server as a child process and passes every message through untouched, with one
// exception: the names and descriptions in the tool list can be replaced, and calls to a replaced name are
// mapped back to the real name. Search behavior, parameters and results stay exactly as the official server
// gives them. With no wording file it is a plain pass through that only supplies the API key.
//
// Usage: node src/proxy.mjs [--wording <file.json>]
// Wording file: { "tools": { "<real tool name>": { "name": "<shown name>", "description": "<shown text>" } },
//                 "instructions": "<optional standing instructions the server gives the agent>" }
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { loadExaKey, officialServerPath } from './env.mjs';

/**
 * @typedef {{ name?: string, description?: string }} Wording
 * @typedef {{ tools: Record<string, Wording>, instructions?: string }} WordingFile
 */

/** @param {string[]} argv @returns {WordingFile} */
export function readWording(argv) {
  const i = argv.indexOf('--wording');
  if (i < 0 || !argv[i + 1]) return { tools: {} };
  const parsed = JSON.parse(fs.readFileSync(argv[i + 1], 'utf8'));
  /** @type {WordingFile} */
  const out = { tools: parsed.tools || {} };
  if (typeof parsed.instructions === 'string') out.instructions = parsed.instructions;
  return out;
}

/**
 * Reads the list of real tool names to keep. Tools not on the list are left out of the tool list.
 * @param {string[]} argv @returns {string[] | null} null means keep every tool
 */
export function readOnly(argv) {
  const i = argv.indexOf('--only');
  if (i < 0 || !argv[i + 1]) return null;
  return argv[i + 1].split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Rewrites one message from the server on its way to the client.
 * @param {any} msg a parsed JSON-RPC message from the server
 * @param {Set<string|number>} listRequestIds ids of tools/list requests that are waiting for an answer
 * @param {WordingFile} wording
 * @param {string[] | null} [only] real tool names to keep, or null for all
 * @param {Set<string|number> | null} [initRequestIds] ids of initialize requests that are waiting for an answer
 * @returns {any}
 */
export function rewriteFromServer(msg, listRequestIds, wording, only = null, initRequestIds = null) {
  // A batch is rewritten message by message.
  if (Array.isArray(msg)) return msg.map((/** @type {any} */ m) => rewriteFromServer(m, listRequestIds, wording, only, initRequestIds));
  // A message with a method is a request or a notice from the server, never an answer. It may reuse an id
  // that one of the client's own requests is still waiting on, and must not be mistaken for that answer.
  if (msg && typeof msg.method === 'string') return msg;
  if (msg && msg.id !== undefined && initRequestIds && initRequestIds.has(msg.id)) {
    // The answer to "initialize" may carry standing instructions for the agent. A wording file can set them.
    initRequestIds.delete(msg.id);
    if (msg.result && typeof wording.instructions === 'string') msg.result = { ...msg.result, instructions: wording.instructions };
    return msg;
  }
  if (!msg || msg.id === undefined || !listRequestIds.has(msg.id)) return msg;
  listRequestIds.delete(msg.id);
  if (!msg.result || !Array.isArray(msg.result.tools)) return msg;
  const kept = only ? msg.result.tools.filter((/** @type {any} */ tool) => only.includes(tool.name)) : msg.result.tools;
  msg.result.tools = kept.map((/** @type {any} */ tool) => {
    const w = wording.tools[tool.name];
    if (!w) return tool;
    const out = { ...tool };
    if (w.name) out.name = w.name;
    if (w.description !== undefined) out.description = w.description;
    return out;
  });
  return msg;
}

/**
 * Rewrites one message from the client on its way to the server.
 * @param {any} msg a parsed JSON-RPC message from the client
 * @param {Set<string|number>} listRequestIds
 * @param {Record<string, string>} shownToReal map from a shown tool name back to the real one
 * @param {Set<string|number> | null} [initRequestIds] collects the ids of initialize requests
 * @returns {any}
 */
export function rewriteFromClient(msg, listRequestIds, shownToReal, initRequestIds = null) {
  if (!msg) return msg;
  if (Array.isArray(msg)) return msg.map((/** @type {any} */ m) => rewriteFromClient(m, listRequestIds, shownToReal, initRequestIds));
  if (msg.method === 'initialize' && msg.id !== undefined && initRequestIds) initRequestIds.add(msg.id);
  if (msg.method === 'tools/list' && msg.id !== undefined) listRequestIds.add(msg.id);
  if (msg.method === 'tools/call' && msg.params && typeof msg.params.name === 'string') {
    const real = shownToReal[msg.params.name];
    if (real) msg.params = { ...msg.params, name: real };
  }
  return msg;
}

/** @param {WordingFile} wording @returns {Record<string, string>} */
export function shownToRealMap(wording) {
  /** @type {Record<string, string>} */
  const map = {};
  for (const [real, w] of Object.entries(wording.tools)) if (w.name && w.name !== real) map[w.name] = real;
  return map;
}

/**
 * Splits a stream into lines and hands each complete line to a callback.
 * @param {NodeJS.ReadableStream} stream @param {(line: string) => void} onLine
 */
function onLines(stream, onLine) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (line.trim()) onLine(line);
    }
  });
}

function main() {
  const wording = readWording(process.argv.slice(2));
  const only = readOnly(process.argv.slice(2));
  const shownToReal = shownToRealMap(wording);
  /** @type {Set<string|number>} */
  const listRequestIds = new Set();
  /** @type {Set<string|number>} */
  const initRequestIds = new Set();

  const key = loadExaKey();
  const child = spawn(process.execPath, [officialServerPath()], {
    env: { ...process.env, ...(key ? { EXA_API_KEY: key } : {}) },
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  onLines(process.stdin, (line) => {
    let out = line;
    try {
      out = JSON.stringify(rewriteFromClient(JSON.parse(line), listRequestIds, shownToReal, initRequestIds));
    } catch {
      // not JSON: pass it through as it came
    }
    child.stdin.write(out + '\n');
  });
  onLines(child.stdout, (line) => {
    let out = line;
    try {
      out = JSON.stringify(rewriteFromServer(JSON.parse(line), listRequestIds, wording, only, initRequestIds));
    } catch {
      // not JSON: pass it through as it came
    }
    process.stdout.write(out + '\n');
  });

  process.stdin.on('end', () => child.stdin.end());
  child.on('exit', (code) => process.exit(code === null ? 1 : code));
  process.on('SIGTERM', () => child.kill());
  process.on('SIGINT', () => child.kill());
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('src/proxy.mjs');
if (isMain) main();
