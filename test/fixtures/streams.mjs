// Synthetic event streams in the shape of `claude -p --output-format stream-json`.
// Every text and link here is made up and neutral. Nothing comes from a real run.

export const ALL_TOOLS = ['Bash', 'Read', 'WebFetch', 'WebSearch', 'mcp__exa__web_fetch_exa', 'mcp__exa__web_search_exa'];

/** @param {{ tools?: string[], server?: string, status?: string }} [o] */
export function init(o = {}) {
  return {
    type: 'system',
    subtype: 'init',
    model: 'test-model',
    claude_code_version: '9.9.9',
    tools: o.tools || ALL_TOOLS,
    mcp_servers: [{ name: o.server || 'exa', status: o.status || 'connected' }],
  };
}

/** @param {...{ id: string, name: string, input?: any }} uses */
export function assistant(...uses) {
  return { type: 'assistant', message: { content: uses.map((u) => ({ type: 'tool_use', id: u.id, name: u.name, input: u.input || {} })) } };
}

/**
 * One message of the model as Claude Code prints it: one assistant event for each tool call, all with the same
 * message id. Returns an array of events; spread it into stream().
 * @param {string} messageId @param {...{ id: string, name: string, input?: any }} uses
 */
export function message(messageId, ...uses) {
  return uses.map((u) => ({ type: 'assistant', message: { id: messageId, content: [{ type: 'tool_use', id: u.id, name: u.name, input: u.input || {} }] } }));
}

/**
 * The same, for a message of a helper agent started by the main agent's tool call `parentId`.
 * @param {string} messageId @param {string} parentId @param {...{ id: string, name: string, input?: any }} uses
 */
export function helperMessage(messageId, parentId, ...uses) {
  return message(messageId, ...uses).map((e) => ({ ...e, parent_tool_use_id: parentId }));
}

/** @param {string} text */
export function assistantText(text) {
  return { type: 'assistant', message: { content: [{ type: 'text', text }] } };
}

/** @param {...{ id: string, content: any, isError?: boolean }} results */
export function user(...results) {
  return { type: 'user', message: { content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, is_error: Boolean(r.isError) })) } };
}

/** @param {{ text?: string, isError?: boolean }} [o] */
export function result(o = {}) {
  return {
    type: 'result',
    subtype: o.isError ? 'error_during_execution' : 'success',
    is_error: Boolean(o.isError),
    result: o.text === undefined ? 'A plain answer.' : o.text,
    num_turns: 3,
    duration_ms: 4500,
    total_cost_usd: 0.012,
    permission_denials: [],
  };
}

/** @param {...any} events @returns {string} one JSON event per line, as the CLI writes them */
export function stream(...events) {
  return events.map((e) => JSON.stringify(e)).join('\n') + '\n';
}
