// @ts-check
// Runs the test: for every question, condition and repeat it starts one fresh headless Claude Code session
// that has the built in web tools and the Exa connector side by side, and records which one the agent calls.
//
// Usage: node src/runner.mjs [--questions file] [--conditions a,b] [--repeats 3] [--model name]
//                            [--mode first|full] [--toolset web|default] [--parallel 4] [--label name] [--only q01,q09]
//                            [--budget 0.75] [--timeout 240]
//
// --mode first (the default) stops a session as soon as its first search call has returned. The first pick
//   is all this mode measures, and it keeps a run to a few cents.
// --mode full lets every session finish, to see the whole sequence of calls and which side the answer cites.
// --toolset web (the default) gives the agent only the four web tools, all loaded from the start.
// --toolset default gives it Claude Code's full default tool set, where the web tools sit behind a tool
//   search step: the agent sees their names, and has to load a tool before it can read its description.
//
// Public output:  runs/<label>/records.jsonl and runs/<label>/meta.json (tool names, the agent's own queries,
//                 sizes, timing, cost; nothing a search tool returned).
// Private output: runs_private/<label>/<run id>.jsonl, the raw event streams, kept out of git.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { ROOT, loadExaKey, officialServerVersion } from './env.mjs';
import { parseRun, answerSources, classifyTool, MAX_READS_BEFORE_STOP } from './parse.mjs';
import { listTools } from './probe_tools.mjs';
import { loadOutage, applyOutage } from './outage.mjs';

/** @param {string} name @param {string} fallback @returns {string} */
function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const questionsFile = path.resolve(ROOT, arg('questions', 'questions/questions.json'));
const conditionsFile = path.resolve(ROOT, 'conditions/conditions.json');
const repeats = Number(arg('repeats', '3'));
const model = arg('model', 'claude-sonnet-5-5');
const mode = arg('mode', 'first') === 'full' ? 'full' : 'first';
const toolset = arg('toolset', 'web') === 'default' ? 'default' : 'web';
const parallel = Number(arg('parallel', '4'));
const label = arg('label', 'main');
const onlyIds = arg('only', '').split(',').filter(Boolean);
const budget = arg('budget', '0.75');
const timeoutMs = Number(arg('timeout', '240')) * 1000;
const wantConditions = arg('conditions', '').split(',').filter(Boolean);
// --meta-only rewrites runs/<label>/meta.json for every condition found in the records, and runs nothing.
const metaOnly = process.argv.includes('--meta-only');
const BUILT_IN = ['WebSearch', 'WebFetch'];
const MAX_WEB_CALLS_WITHOUT_SEARCH = MAX_READS_BEFORE_STOP;
const PROJECT_WORK_ROOT = process.env.AGENTPICK_WORKROOT || (process.platform === 'win32' ? 'C:\\agentpick-work' : path.join(os.tmpdir(), 'agentpick-work'));

/** @typedef {{ id: string, class: string, text: string }} Question */
/** @typedef {{ id: string, label: string, server: string, wording: string | null, hosted?: boolean, url?: string, projectFile?: string, pluginDir?: string }} Condition */

/** @type {{ questions: Question[] }} */
const qFile = JSON.parse(fs.readFileSync(questionsFile, 'utf8'));
/** @type {{ exaTools: string[], conditions: Condition[] }} */
const cFile = JSON.parse(fs.readFileSync(conditionsFile, 'utf8'));
const questions = qFile.questions.filter((q) => onlyIds.length === 0 || onlyIds.includes(q.id));
/** @returns {Set<string>} ids of the conditions that already have records under this label */
function conditionsInRecords() {
  const file = path.join(ROOT, 'runs', label, 'records.jsonl');
  /** @type {Set<string>} */
  const ids = new Set();
  if (!fs.existsSync(file)) return ids;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      ids.add(JSON.parse(line).condition);
    } catch {
      // skip a broken line
    }
  }
  return ids;
}
const recorded = metaOnly ? conditionsInRecords() : new Set();
const conditions = cFile.conditions.filter((c) => (metaOnly ? recorded.has(c.id) : wantConditions.length === 0 || wantConditions.includes(c.id)));

if (!metaOnly && !loadExaKey()) {
  console.error('No Exa key. Put it after EXA_API_KEY= in .env, then run: npm run check-key');
  process.exit(2);
}
if (questions.length === 0 || conditions.length === 0) {
  console.error('Nothing to run: check --only and --conditions.');
  process.exit(2);
}

const publicDir = path.join(ROOT, 'runs', label);
const privateDir = path.join(ROOT, 'runs_private', label);
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(privateDir, { recursive: true });
const recordsPath = path.join(publicDir, 'records.jsonl');

/** @returns {NodeJS.ProcessEnv} the environment without any Claude or Anthropic session variables */
function cleanEnv() {
  /** @type {NodeJS.ProcessEnv} */
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(CLAUDE|ANTHROPIC)/i.test(k)) env[k] = v;
  return env;
}

/**
 * Finds the Claude Code program. On Windows the `claude` command is a small script around an exe;
 * starting the exe directly avoids a shell and its quoting rules.
 * @returns {string}
 */
function findClaude() {
  if (process.env.AGENTPICK_CLAUDE) return process.env.AGENTPICK_CLAUDE;
  if (process.platform !== 'win32') return 'claude';
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir || !fs.existsSync(path.join(dir, 'claude.cmd'))) continue;
    const exe = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
    if (fs.existsSync(exe)) return exe;
  }
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (dir && fs.existsSync(path.join(dir, 'claude.exe'))) return path.join(dir, 'claude.exe');
  }
  throw new Error('Claude Code was not found. Install it, or set AGENTPICK_CLAUDE to the full path of the program.');
}
// Looked up only when sessions will run, so that --meta-only works on a machine without Claude Code.
const CLAUDE = metaOnly ? '' : findClaude();

/** @param {Condition} c @returns {string[]} arguments for the wording proxy */
function proxyArgs(c) {
  const args = ['--only', cFile.exaTools.join(',')];
  if (c.wording) args.push('--wording', path.resolve(ROOT, c.wording));
  return args;
}

/**
 * Asks a hosted MCP server for its standing instructions and its tool list, the way a client does.
 * @param {string} url
 * @returns {Promise<{ instructions: string, version: string, tools: { name: string, description: string }[] }>}
 */
async function hostedInfo(url) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-api-key': loadExaKey() };
  /** @param {Response} res @returns {Promise<any>} */
  const read = async (res) => {
    const text = await res.text();
    const line = text.split(/\n/).find((l) => l.startsWith('data:')) || text;
    return JSON.parse(line.replace(/^data:\s*/, ''));
  };
  const first = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agentpick', version: '0.1.0' } } }) });
  const session = first.headers.get('mcp-session-id');
  const init = await read(first);
  const h2 = session ? { ...headers, 'mcp-session-id': session } : headers;
  await fetch(url, { method: 'POST', headers: h2, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  const list = await read(await fetch(url, { method: 'POST', headers: h2, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) }));
  return {
    instructions: typeof init.result.instructions === 'string' ? init.result.instructions : '',
    version: init.result.serverInfo && init.result.serverInfo.version ? init.result.serverInfo.version : '',
    tools: (list.result.tools || []).map((/** @type {any} */ t) => ({ name: t.name, description: t.description })),
  };
}

/** @type {Record<string, { instructions: string, version: string }>} */
const hostedFacts = {};

/**
 * Reads the name and description of every skill in a plugin folder: the two lines the agent is shown for each.
 * @param {Condition} c @returns {{ name: string, description: string }[]}
 */
function skillsOf(c) {
  if (!c.pluginDir) return [];
  const dir = path.resolve(ROOT, c.pluginDir, 'skills');
  if (!fs.existsSync(dir)) return [];
  /** @type {{ name: string, description: string }[]} */
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const head = fs.readFileSync(file, 'utf8').split(/\r?\n---/)[0];
    const pick = (/** @type {string} */ key) => {
      const m = head.match(new RegExp('^' + key + ':\\s*(.*)$', 'm'));
      return m ? m[1].trim().replace(/^"|"$/g, '') : '';
    };
    out.push({ name: pick('name') || name, description: pick('description') });
  }
  return out;
}

/** @param {Condition} c @returns {string} the standing server instructions of a wording, or an empty string */
function instructionsOf(c) {
  if (c.hosted) return hostedFacts[c.id] ? hostedFacts[c.id].instructions : '';
  if (!c.wording) return '';
  const w = JSON.parse(fs.readFileSync(path.resolve(ROOT, c.wording), 'utf8'));
  return typeof w.instructions === 'string' ? w.instructions : '';
}

/**
 * Removes a temporary folder. On Windows a folder can stay locked for a moment after its process was stopped,
 * so a failure here is not an error: the folder holds no secrets and the system clears it later.
 * @param {string} dir
 */
function removeQuietly(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
  } catch {
    // left for the system to clear
  }
}

/** @param {number} pid kills a process and its children */
function killTree(pid) {
  if (process.platform === 'win32') execFile('taskkill', ['/pid', String(pid), '/T', '/F'], () => {});
  else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
}

/**
 * Runs one headless session and returns the raw event stream.
 * @param {Question} q @param {Condition} c @param {string[]} shownTools the Exa tool names as shown in this condition
 * @returns {Promise<{ stream: string, stderr: string, timedOut: boolean, stoppedEarly: boolean, wallMs: number }>}
 */
function runOnce(q, c, shownTools) {
  return new Promise((resolve) => {
    // A condition with a project file gets that text as CLAUDE.md in its working folder, the way a customer
    // instructs their own agent. Claude Code also reads instruction files in the folders above the working
    // folder, so these runs use a work root outside the home folder to keep personal files out.
    const root = c.projectFile ? PROJECT_WORK_ROOT : os.tmpdir();
    fs.mkdirSync(root, { recursive: true });
    const work = fs.mkdtempSync(path.join(root, 'agentpick-'));
    if (c.projectFile) fs.copyFileSync(path.resolve(ROOT, c.projectFile), path.join(work, 'CLAUDE.md'));
    const mcpConfig = path.join(work, 'mcp.json');
    // A hosted condition talks to Exa's own hosted server, untouched. The key travels in the environment and is
    // named in the config only as a placeholder, so it is never written to disk.
    const server = c.hosted
      ? { type: 'http', url: c.url, headers: { 'x-api-key': '${EXA_API_KEY}' } }
      : { command: process.execPath, args: [path.join(ROOT, 'src', 'proxy.mjs'), ...proxyArgs(c)] };
    fs.writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { [c.server]: server } }));
    // A plugin condition also loads the skills of Exa's official Claude Code plugin from a local copy.
    // Its skills need the Skill tool and may hand work to helper agents, so those are switched on for it.
    // Helper agents are left off in the four tool set: switching them on makes Claude Code drop its direct
    // page reader (WebFetch), which would make this condition differ from the others in more than its skills.
    const extra = c.pluginDir ? (toolset === 'default' ? ['Skill', 'Task', 'Agent'] : ['Skill']) : [];
    // A hosted server can list more tools than the two this test covers (Exa's lists a research agent tool that
    // starts a billable run). The agent sees every tool the server lists, but only the two tools of the test are
    // allowed to run. A call to any other tool is refused by Claude Code and is recorded as a call.
    const mayRun = c.hosted ? shownTools.filter((t) => cFile.exaTools.includes(t)) : shownTools;
    const allowed = [...BUILT_IN, ...extra, ...mayRun.map((t) => 'mcp__' + c.server + '__' + t)];
    const args = [
      '-p',
      '--model', model,
      '--setting-sources', c.projectFile ? 'project,local' : 'local',
      '--strict-mcp-config',
      '--mcp-config', mcpConfig,
      '--tools', toolset === 'default' ? 'default' : [...BUILT_IN, ...(c.pluginDir ? ['Skill'] : [])].join(','),
      '--allowed-tools', ...allowed,
      '--output-format', 'stream-json',
      '--verbose',
      '--no-session-persistence',
      '--max-budget-usd', budget,
    ];
    if (c.pluginDir) args.push('--plugin-dir', path.resolve(ROOT, c.pluginDir));
    const started = Date.now();
    const env = cleanEnv();
    if (c.hosted) env.EXA_API_KEY = loadExaKey();
    const child = spawn(CLAUDE, args, { cwd: work, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stream = '';
    let stderr = '';
    let timedOut = false;
    let stoppedEarly = false;
    let pending = '';
    /** @type {Set<string>} */
    const searchCallIds = new Set();
    let webResults = 0;
    /** @type {Map<string, boolean>} */
    const isWebCall = new Map();

    const stop = () => {
      if (stoppedEarly) return;
      stoppedEarly = true;
      if (child.pid) killTree(child.pid);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) killTree(child.pid);
    }, timeoutMs);

    /** @param {string} line watches the stream so a "first" mode run can end once its first search has returned */
    const watch = (line) => {
      if (mode !== 'first') return;
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        return;
      }
      const content = e && e.message && Array.isArray(e.message.content) ? e.message.content : [];
      if (e.type === 'assistant') {
        for (const part of content) {
          if (part.type !== 'tool_use' || !part.id) continue;
          const k = classifyTool(part.name);
          if (k.side === 'other') continue;
          isWebCall.set(part.id, true);
          if (k.kind === 'search') searchCallIds.add(part.id);
        }
      }
      if (e.type === 'user') {
        for (const part of content) {
          if (part.type !== 'tool_result') continue;
          if (isWebCall.get(part.tool_use_id)) webResults++;
          if (searchCallIds.has(part.tool_use_id)) stop();
        }
        if (webResults >= MAX_WEB_CALLS_WITHOUT_SEARCH) stop();
      }
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      stream += d;
      pending += d;
      let nl;
      while ((nl = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, nl);
        pending = pending.slice(nl + 1);
        if (line.trim()) watch(line);
      }
    });
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', () => {
      clearTimeout(timer);
      removeQuietly(work);
      resolve({ stream, stderr, timedOut, stoppedEarly, wallMs: Date.now() - started });
    });
    child.on('error', (err) => {
      stderr += String(err);
    });
    child.stdin.write(q.text);
    child.stdin.end();
  });
}

/**
 * One key per planned run, so a restart skips what is already recorded.
 * @param {string} m model @param {string} md mode @param {string} ts tool set @param {string} c condition
 * @param {string} q question id @param {number} rep
 */
function jobKey(m, md, ts, c, q, rep) {
  return [m, md, ts, c, q, rep].join('|');
}

/** @param {string} stream @returns {number | null} share of the weekly usage window used, as the CLI reports it */
function weeklyUse(stream) {
  const m = stream.match(/"seven_day":\{"utilization":([0-9.]+)/);
  return m ? Number(m[1]) : null;
}

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = () => new Date().toTimeString().slice(0, 8);

/** Set when Exa refuses a call for lack of credits: no further session is started. */
let outOfCredits = false;
const outage = loadOutage();

async function main() {
  const startedAt = new Date().toISOString();
  const runDate = new Date().toLocaleDateString('en-CA');

  // What each condition shows the agent is read once, here, before the runs. A refresh of the run details
  // (--meta-only) never reads it again: a later look at a live server could show texts that no run ever saw.
  /** @type {Record<string, { name: string, description: string }[]>} */
  const shown = {};
  for (const c of metaOnly ? [] : conditions) {
    if (c.hosted && c.url) {
      const info = await hostedInfo(c.url);
      hostedFacts[c.id] = { instructions: info.instructions, version: info.version };
      shown[c.id] = info.tools;
      continue;
    }
    const tools = await listTools(proxyArgs(c));
    shown[c.id] = tools.map((t) => ({ name: t.name, description: t.description }));
  }

  /** @type {{ q: Question, c: Condition, rep: number }[]} */
  const jobs = [];
  for (let rep = 1; rep <= repeats; rep++) {
    questions.forEach((q, qi) => {
      for (let k = 0; k < conditions.length; k++) jobs.push({ q, c: conditions[(k + qi + rep) % conditions.length], rep });
    });
  }

  if (metaOnly) jobs.length = 0;

  const done = new Set();
  if (fs.existsSync(recordsPath)) {
    for (const line of fs.readFileSync(recordsPath, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line);
        if (r.valid) done.add(jobKey(r.requestedModel || r.model, r.mode, r.toolset || 'web', r.condition, r.questionId, r.repeat));
      } catch {
        // skip a broken line
      }
    }
  }

  let finished = 0;
  let invalid = 0;
  let lastUse = /** @type {number | null} */ (null);
  const total = jobs.length;
  console.log(total + ' runs planned: ' + questions.length + ' questions, ' + conditions.length + ' conditions, ' + repeats + ' repeats, model ' + model + ', mode ' + mode + ', toolset ' + toolset + ', ' + parallel + ' at a time. Already done: ' + done.size);

  /** @param {{ q: Question, c: Condition, rep: number }} job */
  async function work(job) {
    const runId = [model.replace(/[^a-z0-9]+/gi, ''), mode, toolset, job.c.id, job.q.id, 'r' + job.rep].join('_');
    if (done.has(jobKey(model, mode, toolset, job.c.id, job.q.id, job.rep))) {
      finished++;
      return;
    }
    const shownNames = shown[job.c.id].map((t) => t.name);
    let attempt = 0;
    let record = null;
    while (attempt < 3) {
      attempt++;
      const out = await runOnce(job.q, job.c, shownNames);
      fs.writeFileSync(path.join(privateDir, runId + (attempt > 1 ? '_try' + attempt : '') + '.jsonl'), out.stream);
      const parsed = parseRun(out.stream, { exaServer: job.c.server, stoppedEarly: out.stoppedEarly });
      const sources = answerSources(out.stream);
      const use = weeklyUse(out.stream);
      if (use !== null) {
        lastUse = use;
      }
      const { answerUrls, ...publicPart } = parsed;
      record = {
        runId,
        attempt,
        at: new Date().toISOString(),
        requestedModel: model,
        mode,
        toolset,
        questionId: job.q.id,
        questionClass: job.q.class,
        condition: job.c.id,
        repeat: job.rep,
        timedOut: out.timedOut,
        wallMs: out.wallMs,
        ...publicPart,
        answerUrlCount: answerUrls.length,
        answerSources: sources,
      };
      // A call refused for lack of credits means every later run would be refused too. Stop the whole
      // run here, keep what was measured, and never try such a session again: a retry would only pass
      // when the agent happened not to call Exa.
      if (parsed.exaRefused > 0 || /refused for lack of credits/.test(parsed.invalidReason)) {
        outOfCredits = true;
        break;
      }
      // A second attempt is made only when the session never started (no init event in the stream), which
      // says nothing about the agent. A session that started is recorded as it ended, valid or not: trying
      // again until a run comes out valid would choose runs by what the agent did.
      if (/"subtype":"init"/.test(out.stream)) break;
      if (/rate.?limit|overloaded|529|429/i.test(out.stream + out.stderr)) await sleep(60000);
      else await sleep(3000);
    }
    if (record) {
      record = applyOutage(record, outage);
      fs.appendFileSync(recordsPath, JSON.stringify(record) + '\n');
      if (!record.valid) invalid++;
    }
    finished++;
    if (finished % 8 === 0 || finished === total) {
      console.log(clock() + '  ' + finished + ' of ' + total + ' done, ' + invalid + ' invalid' + (lastUse !== null ? ', weekly usage window at ' + Math.round(lastUse * 100) + '%' : ''));
    }
  }

  let next = 0;
  async function lane() {
    while (next < jobs.length && !outOfCredits) {
      const job = jobs[next++];
      await work(job);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, lane));

  const metaPath = path.join(publicDir, 'meta.json');
  /** @type {any} */
  const earlier = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : null;
  /** @type {any[]} */
  const earlierConditions = earlier && Array.isArray(earlier.conditions) ? earlier.conditions : [];
  if (metaOnly && earlierConditions.length === 0) {
    console.error('No run details to refresh for label ' + label + '.');
    process.exit(2);
  }
  // The first description stored for a condition stays: it is what the runs of that condition were shown.
  const nowConditions = conditions
    .filter((c) => !earlierConditions.some((e) => e.id === c.id))
    .map((c) => ({ ...c, toolsShown: shown[c.id], instructions: instructionsOf(c), projectLine: c.projectFile ? fs.readFileSync(path.resolve(ROOT, c.projectFile), 'utf8').trim() : '', skills: skillsOf(c), serverVersion: c.hosted && hostedFacts[c.id] ? hostedFacts[c.id].version : officialServerVersion(), readAt: startedAt }));
  // A label is this test's own name for a condition. It is never shown to the agent, so it follows
  // conditions/conditions.json. Everything else stored for a condition stays as it was first read.
  const mergedConditions = (metaOnly ? earlierConditions : [...earlierConditions, ...nowConditions]).map((/** @type {any} */ c) => {
    const known = cFile.conditions.find((/** @type {any} */ k) => k.id === c.id);
    return known ? { ...c, label: known.label } : c;
  });
  const allRecords = fs.existsSync(recordsPath)
    ? fs.readFileSync(recordsPath, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l))
    : [];
  /** @type {Map<string, any>} */
  const latestById = new Map();
  for (const r of allRecords) latestById.set(r.runId, r);
  const invalidTotal = [...latestById.values()].filter((r) => !r.valid).length;
  const times = [...latestById.values()].map((r) => String(r.at || '')).filter(Boolean).sort();
  const meta = {
    label,
    mode,
    toolset,
    runDate: earlier && earlier.runDate ? earlier.runDate : runDate,
    // the time of the first and of the last recorded run
    startedAt: times.length ? times[0] : startedAt,
    endedAt: times.length ? times[times.length - 1] : startedAt,
    model,
    repeats: metaOnly && earlier && earlier.repeats ? earlier.repeats : repeats,
    questionsFile: path.relative(ROOT, questionsFile).replace(/\\/g, '/'),
    questionCount: questions.length,
    conditions: mergedConditions,
    builtInTools: toolset === 'default' ? ['Claude Code default tool set'] : BUILT_IN,
    exaMcpServer: 'exa-mcp-server ' + officialServerVersion(),
    login: 'Claude subscription login (claude.ai), not an API key',
    node: process.version,
    platform: process.platform,
    invalidRuns: invalidTotal,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
  if (outOfCredits) {
    console.error('STOPPED: Exa refused a call for lack of credits. No further session was started. Add credits, then start again: finished runs are skipped.');
    process.exitCode = 3;
    return;
  }
  console.log('Finished. Records: ' + path.relative(ROOT, recordsPath) + '. Invalid runs: ' + invalid + '.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
