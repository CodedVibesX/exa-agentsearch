import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteFromServer, rewriteFromClient, shownToRealMap, readOnly, readWording } from '../src/proxy.mjs';

const WORDING = {
  tools: {
    web_search_exa: { name: 'find_pages', description: 'Shown text for the search tool.' },
    web_fetch_exa: { description: 'Shown text for the read tool.' },
    unchanged_tool: { name: 'unchanged_tool' },
  },
};

function toolList(id) {
  return {
    jsonrpc: '2.0',
    id,
    result: {
      tools: [
        { name: 'web_search_exa', description: 'Real search text.', inputSchema: { type: 'object' } },
        { name: 'web_fetch_exa', description: 'Real read text.', inputSchema: { type: 'object' } },
        { name: 'company_research_exa', description: 'Real other text.', inputSchema: { type: 'object' } },
      ],
    },
  };
}

test('rewriteFromServer: renames and rewords listed tools in the answer to a tools/list request', () => {
  const ids = new Set([7]);
  const out = rewriteFromServer(toolList(7), ids, WORDING);
  assert.deepEqual(
    out.result.tools.map((t) => [t.name, t.description]),
    [
      ['find_pages', 'Shown text for the search tool.'],
      ['web_fetch_exa', 'Shown text for the read tool.'],
      ['company_research_exa', 'Real other text.'],
    ],
  );
  assert.deepEqual(out.result.tools[0].inputSchema, { type: 'object' }, 'parameters stay as the server gave them');
  assert.equal(ids.has(7), false, 'the id is forgotten once answered');
});

test('rewriteFromServer: leaves other messages alone', () => {
  const ids = new Set([1]);
  // a tool list answer to an id that was not a tools/list request
  const other = toolList(2);
  const before = JSON.stringify(other);
  assert.equal(JSON.stringify(rewriteFromServer(other, ids, WORDING)), before);
  // a tools/call result that mentions a tool name
  const call = { jsonrpc: '2.0', id: 3, result: { content: [{ type: 'text', text: 'web_search_exa' }] } };
  const callBefore = JSON.stringify(call);
  assert.equal(JSON.stringify(rewriteFromServer(call, ids, WORDING)), callBefore);
  // a notification without an id
  const note = { jsonrpc: '2.0', method: 'notifications/tools/list_changed' };
  assert.equal(rewriteFromServer(note, ids, WORDING), note);
  // an error answer to a listed id is passed through and the id is forgotten
  const err = { jsonrpc: '2.0', id: 1, error: { code: -1, message: 'nope' } };
  assert.deepEqual(rewriteFromServer(err, ids, WORDING), { jsonrpc: '2.0', id: 1, error: { code: -1, message: 'nope' } });
  assert.equal(ids.has(1), false);
  assert.equal(rewriteFromServer(null, ids, WORDING), null);
});

test('rewriteFromServer: an empty wording is a pass through', () => {
  const out = rewriteFromServer(toolList('a'), new Set(['a']), { tools: {} });
  assert.deepEqual(out, toolList('a'));
});

test('rewriteFromServer: the only filter keeps listed real names, before renaming', () => {
  const out = rewriteFromServer(toolList(9), new Set([9]), WORDING, ['web_search_exa', 'web_fetch_exa']);
  assert.deepEqual(out.result.tools.map((t) => t.name), ['find_pages', 'web_fetch_exa']);
  const none = rewriteFromServer(toolList(10), new Set([10]), { tools: {} }, null);
  assert.equal(none.result.tools.length, 3, 'null keeps every tool');
});

test('rewriteFromClient: remembers tools/list ids and maps shown names back on tools/call', () => {
  const ids = new Set();
  const map = shownToRealMap(WORDING);
  rewriteFromClient({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, ids, map);
  assert.equal(ids.has(4), true);
  rewriteFromClient({ jsonrpc: '2.0', method: 'tools/list' }, ids, map);
  assert.equal(ids.size, 1, 'a message without an id is not remembered');

  const call = rewriteFromClient({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'find_pages', arguments: { query: 'q' } } }, ids, map);
  assert.deepEqual(call.params, { name: 'web_search_exa', arguments: { query: 'q' } });
  const real = rewriteFromClient({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'web_fetch_exa', arguments: {} } }, ids, map);
  assert.equal(real.params.name, 'web_fetch_exa');
  const other = rewriteFromClient({ jsonrpc: '2.0', id: 7, method: 'resources/read', params: { name: 'find_pages' } }, ids, map);
  assert.equal(other.params.name, 'find_pages', 'only tools/call is mapped');
  assert.equal(ids.has(5), false);
});

test('initialize: a wording with instructions sets result.instructions on the answer to initialize only', () => {
  const wording = { tools: {}, instructions: 'Made up standing instructions.' };
  const listIds = new Set();
  const initIds = new Set();
  rewriteFromClient({ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} }, listIds, {}, initIds);
  assert.equal(initIds.has(0), true);
  assert.equal(listIds.size, 0);
  rewriteFromClient({ jsonrpc: '2.0', method: 'initialize' }, listIds, {}, initIds);
  assert.equal(initIds.size, 1, 'a message without an id is not remembered');

  const answer = { jsonrpc: '2.0', id: 0, result: { protocolVersion: 'x', serverInfo: { name: 's' }, instructions: 'Real text.' } };
  const out = rewriteFromServer(answer, listIds, wording, null, initIds);
  assert.equal(out.result.instructions, 'Made up standing instructions.');
  assert.deepEqual(out.result.serverInfo, { name: 's' });
  assert.equal(initIds.has(0), false, 'the id is forgotten once answered');

  // an answer to another id with the same shape is left alone
  const other = { jsonrpc: '2.0', id: 1, result: { instructions: 'Real text.' } };
  assert.equal(rewriteFromServer(other, listIds, wording, null, initIds).result.instructions, 'Real text.');
});

test('initialize: without instructions in the wording, the server text stays', () => {
  const initIds = new Set([3]);
  const answer = { jsonrpc: '2.0', id: 3, result: { instructions: 'Real text.' } };
  assert.equal(rewriteFromServer(answer, new Set(), { tools: {} }, null, initIds).result.instructions, 'Real text.');
  const noTracking = { jsonrpc: '2.0', id: 4, result: { instructions: 'Real text.' } };
  assert.equal(rewriteFromServer(noTracking, new Set(), { tools: {}, instructions: 'x' }).result.instructions, 'Real text.', 'no init id set means no change');
});

test('shownToRealMap: only renamed tools', () => {
  assert.deepEqual(shownToRealMap(WORDING), { find_pages: 'web_search_exa' });
  assert.deepEqual(shownToRealMap({ tools: {} }), {});
});

test('readOnly and readWording: command line flags', () => {
  assert.equal(readOnly([]), null);
  assert.equal(readOnly(['--only']), null);
  assert.deepEqual(readOnly(['--only', 'a, b,,c']), ['a', 'b', 'c']);
  assert.deepEqual(readWording([]), { tools: {} });
});

test('rewriteFromServer: a request from the server that reuses the id of a waiting tools/list is not taken for the answer', () => {
  const wording = { tools: { web_search_exa: { name: 'find', description: 'new text' } } };
  const waiting = new Set([1]);
  const request = { jsonrpc: '2.0', id: 1, method: 'roots/list' };
  assert.deepEqual(rewriteFromServer(structuredClone(request), waiting, wording), request);
  assert.ok(waiting.has(1), 'the id still waits for its real answer');
  const answer = rewriteFromServer({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'web_search_exa', description: 'real' }] } }, waiting, wording);
  assert.deepEqual(answer.result.tools, [{ name: 'find', description: 'new text' }]);
  assert.equal(waiting.size, 0);
});

test('a batch is rewritten message by message, in both directions', () => {
  const wording = { tools: { web_search_exa: { name: 'find', description: 'new text' } } };
  const waiting = new Set();
  const sent = rewriteFromClient(
    [
      { jsonrpc: '2.0', id: 7, method: 'tools/list' },
      { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'find', arguments: { query: 'x' } } },
    ],
    waiting,
    shownToRealMap(wording),
  );
  assert.ok(Array.isArray(sent) && sent.length === 2);
  assert.equal(sent[1].params.name, 'web_search_exa');
  assert.ok(waiting.has(7));
  const back = rewriteFromServer(
    [
      { jsonrpc: '2.0', id: 7, result: { tools: [{ name: 'web_search_exa', description: 'real' }] } },
      { jsonrpc: '2.0', method: 'notifications/progress', params: {} },
    ],
    waiting,
    wording,
  );
  assert.deepEqual(back[0].result.tools, [{ name: 'find', description: 'new text' }]);
  assert.deepEqual(back[1], { jsonrpc: '2.0', method: 'notifications/progress', params: {} });
});
