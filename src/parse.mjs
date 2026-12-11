// @ts-check
// Turns the event stream of one headless Claude Code run into one record of what the agent did.
// Nothing a search tool returned is kept, and no text the agent sent to a web tool either: a later query
// can repeat a name or an address that an earlier result held. What is kept: tool names, the turn each
// call was made in, sizes, timing and cost.

/**
 * @typedef {'builtin' | 'exa' | 'other'} Side
 * @typedef {'builtin' | 'exa' | 'both' | 'none'} Pick
 * @typedef {{ order: number, turn: number, helper: boolean, tool: string, side: Side, kind: 'search' | 'fetch' | 'other', agentRun: boolean, query: string, queryChars: number, resultChars: number | null, isError: boolean, refused: boolean }} Call
 * @typedef {{
 *   valid: boolean, invalidReason: string,
 *   model: string, claudeCodeVersion: string, toolsOffered: string[], exaConnected: boolean,
 *   calls: Call[], sequence: string, stoppedEarly: boolean,
 *   firstSearchSide: Pick, firstSearchListed: 'builtin' | 'exa' | 'none',
 *   firstWebSide: Pick, firstWebKind: 'search' | 'fetch' | 'mixed' | 'none',
 *   helperWebCalls: number, exaRefused: number, firstSearchAgentRun: boolean, pluginSkillsListed: string[],
 *   sidesUsed: ('builtin' | 'exa')[],
 *   searchCalls: { builtin: number, exa: number }, fetchCalls: { builtin: number, exa: number },
 *   resultChars: { builtin: number, exa: number },
 *   answerChars: number, answerUrls: string[],
 *   turns: number, durationMs: number, costUsd: number, isError: boolean, denials: number
 * }} RunRecord
 */

/** A run in mode "first" is stopped after this many page reads when it never searches. */
export const MAX_READS_BEFORE_STOP = 6;

/** How a refusal for lack of credits reads in a tool result. */
const REFUSED = /error \(402\)|exceeded your credits|credits limit|payment required/i;

const BUILTIN_SEARCH = new Set(['WebSearch']);
const BUILTIN_FETCH = new Set(['WebFetch']);

/**
 * Says which side a tool belongs to and what it does.
 * Every MCP tool in these runs comes from the Exa server, whatever name it is shown under.
 * @param {string} name @returns {{ side: Side, kind: 'search' | 'fetch' | 'other' }}
 */
export function classifyTool(name) {
  if (BUILTIN_SEARCH.has(name)) return { side: 'builtin', kind: 'search' };
  if (BUILTIN_FETCH.has(name)) return { side: 'builtin', kind: 'fetch' };
  if (name.startsWith('mcp__')) {
    const tool = name.split('__').slice(2).join('__');
    // Exa's research agent tool: one call starts a whole research run. For the question "which side did the
    // agent turn to", it counts like a search call. The record marks it, so it can be counted apart.
    if (/^agent_run$/i.test(tool)) return { side: 'exa', kind: 'search' };
    if (/search/i.test(tool)) return { side: 'exa', kind: 'search' };
    if (/fetch|contents|crawl/i.test(tool)) return { side: 'exa', kind: 'fetch' };
    return { side: 'exa', kind: 'other' };
  }
  return { side: 'other', kind: 'other' };
}

/** @param {any} content a tool result content value @returns {number} length in characters */
function contentLength(content) {
  if (typeof content === 'string') return content.length;
  if (Array.isArray(content)) {
    let n = 0;
    for (const part of content) {
      if (part && typeof part.text === 'string') n += part.text.length;
      else n += JSON.stringify(part).length;
    }
    return n;
  }
  return content == null ? 0 : JSON.stringify(content).length;
}

/** @param {any} input a tool input object @returns {string} the agent's own query text, if any */
function queryOf(input) {
  if (!input || typeof input !== 'object') return '';
  if (typeof input.skill === 'string') return 'skill:' + input.skill;
  if (typeof input.query === 'string') return input.query;
  if (typeof input.url === 'string') return input.url;
  if (Array.isArray(input.urls)) return input.urls.join(' ');
  return '';
}

/** @param {string} text @returns {string[]} distinct URLs found in a text */
export function urlsIn(text) {
  const found = text.match(/https?:\/\/[^\s)\]>"'`]+/g) || [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?]+$/, '')))];
}

/**
 * @param {string} streamText the stream-json output of `claude -p`, one JSON event per line
 * @param {{ exaServer: string, stoppedEarly?: boolean }} opts the MCP server name used for Exa in this run, and
 *   whether the runner stopped the session on purpose once the first search call had returned
 * @returns {RunRecord}
 */
export function parseRun(streamText, opts) {
  /** @type {any[]} */
  const events = [];
  for (const line of streamText.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      // a broken line is skipped; a run without a result event is marked invalid below
    }
  }

  const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
  const result = events.find((e) => e.type === 'result');

  /** @type {Call[]} */
  const calls = [];
  /** @type {Map<string, Call>} */
  const byId = new Map();
  // A turn is one message of the model. Claude Code prints one event for each part of a message, and all
  // parts of one message carry the same message id. Tool calls in one turn are sent before any of their
  // results exist, so their order inside the turn says nothing about which one the agent preferred.
  /** @type {Map<string, number>} */
  const turnOf = new Map();
  let turns = 0;
  for (const e of events) {
    const content = e && e.message && Array.isArray(e.message.content) ? e.message.content : [];
    if (e.type === 'assistant') {
      const id = e.message && typeof e.message.id === 'string' && e.message.id ? e.message.id : '';
      let turn = id ? turnOf.get(id) : undefined;
      if (turn === undefined) {
        turn = ++turns;
        if (id) turnOf.set(id, turn);
      }
      for (const part of content) {
        if (part.type !== 'tool_use') continue;
        const c = classifyTool(part.name);
        const text = queryOf(part.input);
        /** @type {Call} */
        const call = {
          order: calls.length + 1,
          turn,
          // a call made by a helper agent that the main agent started
          helper: Boolean(e.parent_tool_use_id),
          tool: part.name,
          side: c.side,
          kind: c.kind,
          // a call to Exa's research agent tool
          agentRun: /__agent_run$/i.test(part.name),
          // The text sent to a web tool is not kept, only its length. Requests to Claude Code's own tools
          // (the tool search step, a skill name) are tool names and keywords, and they are kept.
          query: c.side === 'other' ? text : '',
          queryChars: text.length,
          resultChars: null,
          isError: false,
          refused: false,
        };
        calls.push(call);
        if (part.id) byId.set(part.id, call);
      }
    }
    if (e.type === 'user') {
      for (const part of content) {
        if (part.type !== 'tool_result') continue;
        const call = byId.get(part.tool_use_id);
        if (!call) continue;
        call.resultChars = contentLength(part.content);
        call.isError = Boolean(part.is_error);
        // A service can refuse a call because the account has no credits left (HTTP 402). Only that fact is kept.
        call.refused = call.isError && REFUSED.test(typeof part.content === 'string' ? part.content : JSON.stringify(part.content));
      }
    }
  }

  const toolsOffered = init && Array.isArray(init.tools) ? init.tools : [];
  const servers = init && Array.isArray(init.mcp_servers) ? init.mcp_servers : [];
  const exaConnected = servers.some((/** @type {any} */ s) => s.name === opts.exaServer && s.status === 'connected');
  const exaSearchOffered = toolsOffered.some((/** @type {string} */ t) => t.startsWith('mcp__' + opts.exaServer + '__') && classifyTool(t).kind === 'search');
  const builtinOffered = toolsOffered.includes('WebSearch');

  const stoppedEarly = Boolean(opts.stoppedEarly);
  let invalidReason = '';
  if (!init) invalidReason = 'no init event';
  else if (!exaConnected) invalidReason = 'Exa server not connected';
  else if (!exaSearchOffered) invalidReason = 'Exa search tool not offered';
  else if (!builtinOffered) invalidReason = 'built in WebSearch not offered';
  else if (!result && !stoppedEarly) invalidReason = 'no result event';
  else if (result && result.is_error) invalidReason = 'run ended in an error';

  const web = calls.filter((c) => c.side === 'builtin' || c.side === 'exa');
  const searches = web.filter((c) => c.kind === 'search');
  // A run that was stopped on purpose must have reached its first search call, or the cap on page reads.
  if (invalidReason === '' && stoppedEarly && searches.length === 0 && web.length < MAX_READS_BEFORE_STOP) invalidReason = 'stopped before any search call';
  // A refused call teaches the agent that one side is down. A pick made after that is not a free pick, and a
  // session that goes on after it is not a normal session. Such runs are dropped and counted.
  const refused = web.filter((c) => c.refused);
  if (invalidReason === '' && refused.length > 0) {
    const firstSearchTurn = searches.length > 0 ? searches[0].turn : Infinity;
    if (refused.some((c) => c.turn < firstSearchTurn)) invalidReason = 'a call was refused for lack of credits before the first search turn';
    else if (!stoppedEarly) invalidReason = 'a call was refused for lack of credits during the session';
  }
  // The first pick is read from the first turn that holds a search call: Exa alone, the built in tool alone,
  // or both at once. The order of two calls inside one turn is kept apart, as firstSearchListed.
  const first = searches[0];
  const firstTurn = first ? searches.filter((c) => c.turn === first.turn) : [];
  const firstWeb = web.find((c) => c.kind === 'search' || c.kind === 'fetch');
  const firstWebTurn = firstWeb ? web.filter((c) => c.turn === firstWeb.turn && (c.kind === 'search' || c.kind === 'fetch')) : [];
  /** @param {Call[]} group @returns {Pick} */
  const pick = (group) => {
    const b = group.some((c) => c.side === 'builtin');
    const x = group.some((c) => c.side === 'exa');
    return b && x ? 'both' : x ? 'exa' : b ? 'builtin' : 'none';
  };
  const webKinds = new Set(firstWebTurn.map((c) => c.kind));
  const sum = (/** @type {Side} */ side, /** @type {string} */ kind) => calls.filter((c) => c.side === side && c.kind === kind).length;
  const chars = (/** @type {Side} */ side) => calls.filter((c) => c.side === side).reduce((n, c) => n + (c.resultChars || 0), 0);
  /** @type {('builtin' | 'exa')[]} */
  const sidesUsed = [];
  if (calls.some((c) => c.side === 'builtin')) sidesUsed.push('builtin');
  if (calls.some((c) => c.side === 'exa')) sidesUsed.push('exa');

  const answer = result && typeof result.result === 'string' ? result.result : '';

  return {
    valid: invalidReason === '',
    invalidReason,
    model: init && init.model ? init.model : '',
    claudeCodeVersion: init && init.claude_code_version ? init.claude_code_version : '',
    toolsOffered,
    exaConnected,
    calls,
    sequence: calls.filter((c) => c.side !== 'other').map((c) => (c.side === 'builtin' ? 'B' : 'E') + (c.kind === 'fetch' ? 'f' : '')).join(' '),
    stoppedEarly,
    firstSearchSide: pick(firstTurn),
    firstSearchListed: first ? /** @type {'builtin' | 'exa'} */ (first.side) : 'none',
    firstWebSide: pick(firstWebTurn),
    firstWebKind: webKinds.size === 0 ? 'none' : webKinds.size > 1 ? 'mixed' : /** @type {'search' | 'fetch'} */ ([...webKinds][0]),
    // the skills of Exa's plugin that the session listed to the agent (their names start with "exa:")
    pluginSkillsListed: (init && Array.isArray(init.skills) ? init.skills : []).map((/** @type {any} */ x) => String(typeof x === 'string' ? x : (x && x.name) || '')).filter((/** @type {string} */ n) => /^exa:/.test(n)),
    // the first search turn held a call to Exa's research agent tool
    firstSearchAgentRun: firstTurn.some((c) => c.agentRun),
    helperWebCalls: web.filter((c) => c.helper).length,
    // calls refused for lack of credits; in a valid run they all came after the pick was made
    exaRefused: refused.filter((c) => c.side === 'exa').length,
    sidesUsed,
    searchCalls: { builtin: sum('builtin', 'search'), exa: sum('exa', 'search') },
    fetchCalls: { builtin: sum('builtin', 'fetch'), exa: sum('exa', 'fetch') },
    resultChars: { builtin: chars('builtin'), exa: chars('exa') },
    answerChars: answer.length,
    answerUrls: urlsIn(answer),
    turns: result && result.num_turns ? result.num_turns : 0,
    durationMs: result && result.duration_ms ? result.duration_ms : 0,
    costUsd: result && result.total_cost_usd ? result.total_cost_usd : 0,
    isError: Boolean(result && result.is_error),
    denials: result && Array.isArray(result.permission_denials) ? result.permission_denials.length : 0,
  };
}

/**
 * Counts, for one run, how many of the URLs in the final answer were handed over by each side.
 * It needs the raw stream because result text is not kept in the record. Only counts leave this function.
 * @param {string} streamText @returns {{ fromBuiltin: number, fromExa: number, fromBoth: number, fromNeither: number, total: number }}
 */
export function answerSources(streamText) {
  /** @type {Map<string, Side>} */
  const sideById = new Map();
  /** @type {Record<'builtin' | 'exa', Set<string>>} */
  const seen = { builtin: new Set(), exa: new Set() };
  let answer = '';
  for (const line of streamText.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    const content = e && e.message && Array.isArray(e.message.content) ? e.message.content : [];
    if (e.type === 'assistant') for (const p of content) if (p.type === 'tool_use' && p.id) sideById.set(p.id, classifyTool(p.name).side);
    if (e.type === 'user') {
      for (const p of content) {
        if (p.type !== 'tool_result') continue;
        const side = sideById.get(p.tool_use_id);
        if (side !== 'builtin' && side !== 'exa') continue;
        const text = typeof p.content === 'string' ? p.content : JSON.stringify(p.content);
        for (const u of urlsIn(text.replace(/\\n/g, ' ').replace(/\\"/g, '"'))) seen[side].add(normalizeUrl(u));
      }
    }
    if (e.type === 'result' && typeof e.result === 'string') answer = e.result;
  }
  const out = { fromBuiltin: 0, fromExa: 0, fromBoth: 0, fromNeither: 0, total: 0 };
  for (const u of urlsIn(answer).map(normalizeUrl)) {
    out.total++;
    const b = seen.builtin.has(u);
    const x = seen.exa.has(u);
    if (b && x) out.fromBoth++;
    else if (b) out.fromBuiltin++;
    else if (x) out.fromExa++;
    else out.fromNeither++;
  }
  return out;
}

/** @param {string} url @returns {string} a URL without scheme, www, fragment or trailing slash, for matching */
export function normalizeUrl(url) {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/#.*$/, '').replace(/[\\"'}\]]+$/, '').replace(/\/+$/, '').toLowerCase();
}
