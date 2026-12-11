import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyTool, parseRun, answerSources, urlsIn, normalizeUrl } from '../src/parse.mjs';
import { init, assistant, assistantText, message, helperMessage, user, result, stream } from './fixtures/streams.mjs';

const EXA = { exaServer: 'exa' };
const S_EXA = 'mcp__exa__web_search_exa';
const F_EXA = 'mcp__exa__web_fetch_exa';

test('classifyTool: built in, Exa and other tools', () => {
  assert.deepEqual(classifyTool('WebSearch'), { side: 'builtin', kind: 'search' });
  assert.deepEqual(classifyTool('WebFetch'), { side: 'builtin', kind: 'fetch' });
  assert.deepEqual(classifyTool(S_EXA), { side: 'exa', kind: 'search' });
  assert.deepEqual(classifyTool(F_EXA), { side: 'exa', kind: 'fetch' });
  assert.deepEqual(classifyTool('mcp__b__get_contents'), { side: 'exa', kind: 'fetch' });
  assert.deepEqual(classifyTool('mcp__b__crawl_page'), { side: 'exa', kind: 'fetch' });
  assert.deepEqual(classifyTool('mcp__b__list_things'), { side: 'exa', kind: 'other' });
  assert.deepEqual(classifyTool('Bash'), { side: 'other', kind: 'other' });
  assert.deepEqual(classifyTool('websearch_helper'), { side: 'other', kind: 'other' });
});

test('classifyTool: the server name does not count as the tool name', () => {
  // a server whose name contains "search" must not turn a fetch tool into a search tool
  assert.deepEqual(classifyTool('mcp__search__web_fetch_b'), { side: 'exa', kind: 'fetch' });
});

test('built in search first', () => {
  const r = parseRun(
    stream(
      init(),
      assistant({ id: 't1', name: 'WebSearch', input: { query: 'first query' } }),
      user({ id: 't1', content: 'abcdefghij' }),
      assistant({ id: 't2', name: S_EXA, input: { query: 'second query' } }),
      user({ id: 't2', content: 'abc' }),
      result(),
    ),
    EXA,
  );
  assert.equal(r.valid, true);
  assert.equal(r.invalidReason, '');
  assert.equal(r.firstSearchSide, 'builtin');
  assert.equal(r.firstWebSide, 'builtin');
  assert.equal(r.firstWebKind, 'search');
  assert.equal(r.sequence, 'B E');
  assert.deepEqual(r.sidesUsed, ['builtin', 'exa']);
  assert.deepEqual(r.searchCalls, { builtin: 1, exa: 1 });
  assert.deepEqual(r.fetchCalls, { builtin: 0, exa: 0 });
  assert.deepEqual(r.resultChars, { builtin: 10, exa: 3 });
  assert.deepEqual(r.calls.map((c) => [c.order, c.turn, c.helper, c.query, c.queryChars]), [[1, 1, false, '', 'first query'.length], [2, 2, false, '', 'second query'.length]]);
  assert.equal(r.firstSearchListed, 'builtin');
  assert.equal(r.helperWebCalls, 0);
  assert.equal(r.model, 'test-model');
  assert.equal(r.claudeCodeVersion, '9.9.9');
  assert.equal(r.turns, 3);
  assert.equal(r.durationMs, 4500);
  assert.equal(r.costUsd, 0.012);
  assert.equal(r.denials, 0);
});

test('Exa search first', () => {
  const r = parseRun(
    stream(init(), assistant({ id: 'a', name: S_EXA, input: { query: 'q' } }), user({ id: 'a', content: 'x' }), assistant({ id: 'b', name: 'WebSearch', input: { query: 'q2' } }), result()),
    EXA,
  );
  assert.equal(r.valid, true);
  assert.equal(r.firstSearchSide, 'exa');
  assert.equal(r.firstWebSide, 'exa');
  assert.equal(r.sequence, 'E B');
  assert.deepEqual(r.sidesUsed, ['builtin', 'exa']);
  assert.equal(r.calls[1].resultChars, null, 'a call with no result has no size');
});

test('a page read before any search: first web tool is a fetch, first search comes later', () => {
  const r = parseRun(
    stream(
      init(),
      assistant({ id: 'f', name: 'WebFetch', input: { url: 'https://docs.example.org/page', prompt: 'read it' } }),
      user({ id: 'f', content: 'page text' }),
      assistant({ id: 's', name: S_EXA, input: { query: 'later query' } }),
      result(),
    ),
    EXA,
  );
  assert.equal(r.firstWebSide, 'builtin');
  assert.equal(r.firstWebKind, 'fetch');
  assert.equal(r.firstSearchSide, 'exa');
  assert.equal(r.sequence, 'Bf E');
  assert.equal(r.calls[0].query, '', 'the address sent to a page read is not kept');
  assert.equal(r.calls[0].queryChars, 'https://docs.example.org/page'.length);
  assert.deepEqual(r.fetchCalls, { builtin: 1, exa: 0 });
});

test('a page read and no search at all: first search side is none', () => {
  const r = parseRun(stream(init(), assistant({ id: 'f', name: F_EXA, input: { urls: ['https://a.example/1', 'https://a.example/2'] } }), result()), EXA);
  assert.equal(r.firstSearchSide, 'none');
  assert.equal(r.firstWebSide, 'exa');
  assert.equal(r.firstWebKind, 'fetch');
  assert.equal(r.sequence, 'Ef');
  assert.equal(r.calls[0].query, '');
  assert.equal(r.calls[0].queryChars, 'https://a.example/1 https://a.example/2'.length);
  assert.equal(r.firstSearchListed, 'none');
});

test('two search calls in one message: both at once, and the side written first is kept apart', () => {
  for (const [a, b] of [[S_EXA, 'WebSearch'], ['WebSearch', S_EXA]]) {
    // Claude Code prints each part of one message as its own assistant event, all with the same message id
    const r = parseRun(stream(init(), ...message('msg_1', { id: '1', name: a, input: { query: 'q one' } }, { id: '2', name: b, input: { query: 'q two' } }), user({ id: '1', content: 'x' }, { id: '2', content: 'y' }), result()), EXA);
    assert.equal(r.valid, true);
    assert.equal(r.firstSearchSide, 'both', a + ' then ' + b);
    assert.equal(r.firstWebSide, 'both');
    assert.equal(r.firstWebKind, 'search');
    assert.equal(r.firstSearchListed, a === S_EXA ? 'exa' : 'builtin');
    assert.deepEqual(r.calls.map((c) => c.turn), [1, 1]);
  }
  // one event that holds two tool calls is one message too
  const oneEvent = parseRun(stream(init(), assistant({ id: '1', name: 'WebSearch' }, { id: '2', name: S_EXA }), result()), EXA);
  assert.equal(oneEvent.firstSearchSide, 'both');
  assert.equal(oneEvent.firstSearchListed, 'builtin');
  assert.equal(oneEvent.sequence, 'B E');
});

test('a search in one message and the other side in a later message: the first message decides', () => {
  const builtinFirst = parseRun(stream(init(), ...message('m1', { id: '1', name: 'WebSearch' }), user({ id: '1', content: 'x' }), ...message('m2', { id: '2', name: S_EXA }), result()), EXA);
  assert.equal(builtinFirst.firstSearchSide, 'builtin');
  assert.equal(builtinFirst.firstSearchListed, 'builtin');
  assert.deepEqual(builtinFirst.calls.map((c) => c.turn), [1, 2]);
  const exaFirst = parseRun(stream(init(), ...message('m1', { id: '1', name: S_EXA }), user({ id: '1', content: 'x' }), ...message('m2', { id: '2', name: 'WebSearch' }), result()), EXA);
  assert.equal(exaFirst.firstSearchSide, 'exa');
  assert.equal(exaFirst.firstWebSide, 'exa');
});

test('a page read and a search in the same first web message: the first web kind is mixed', () => {
  const r = parseRun(stream(init(), ...message('m1', { id: 'f', name: 'WebFetch', input: { url: 'https://a.example/p' } }, { id: 's', name: S_EXA, input: { query: 'q' } }), result()), EXA);
  assert.equal(r.firstWebKind, 'mixed');
  assert.equal(r.firstWebSide, 'both');
  assert.equal(r.firstSearchSide, 'exa');
  const sameSide = parseRun(stream(init(), ...message('m1', { id: 'f', name: F_EXA }, { id: 's', name: S_EXA }), result()), EXA);
  assert.equal(sameSide.firstWebKind, 'mixed');
  assert.equal(sameSide.firstWebSide, 'exa');
});

test('an assistant event without a message id is its own turn', () => {
  const r = parseRun(stream(init(), assistant({ id: '1', name: 'WebSearch' }), assistant({ id: '2', name: S_EXA }), assistantText('done'), result()), EXA);
  assert.deepEqual(r.calls.map((c) => c.turn), [1, 2]);
  assert.equal(r.firstSearchSide, 'builtin');
  // a message with an id, then one without, then the first id again: the id joins its own turn
  const mixed = parseRun(stream(init(), ...message('m1', { id: '1', name: 'Bash' }), assistant({ id: '2', name: 'WebSearch' }), ...message('m1', { id: '3', name: S_EXA }), result()), EXA);
  assert.deepEqual(mixed.calls.map((c) => c.turn), [1, 2, 1]);
});

test('no text sent to a web tool is kept, only its length; tool search requests and skill names are kept', () => {
  // a made up company and a made up address, as a query could repeat them from an earlier result
  const secret = 'Quillfeather Anvilworks, 4417 Marrowind Lane, Tessaly';
  const url = 'https://quillfeather-anvilworks.example/4417-marrowind-lane';
  const r = parseRun(
    stream(
      init(),
      ...message('m1', { id: 't', name: 'ToolSearch', input: { query: 'select:WebSearch,mcp__exa__web_search_exa', max_results: 2 } }, { id: 'k', name: 'Skill', input: { skill: 'made-up-skill' } }),
      ...message('m2', { id: 'b', name: 'WebSearch', input: { query: secret } }, { id: 'e', name: S_EXA, input: { query: secret, numResults: 5 } }),
      ...message('m3', { id: 'f', name: 'WebFetch', input: { url, prompt: 'read' } }, { id: 'g', name: F_EXA, input: { urls: [url, url + '/2'] } }),
      result(),
    ),
    EXA,
  );
  const json = JSON.stringify(r);
  for (const needle of ['Quillfeather', 'Anvilworks', 'Marrowind', '4417', 'Tessaly', 'quillfeather']) assert.ok(!json.includes(needle), needle + ' must not be kept');
  const byTool = Object.fromEntries(r.calls.map((c) => [c.tool, c]));
  assert.equal(byTool.WebSearch.query, '');
  assert.equal(byTool.WebSearch.queryChars, secret.length);
  assert.equal(byTool[S_EXA].query, '');
  assert.equal(byTool[S_EXA].queryChars, secret.length);
  assert.equal(byTool.WebFetch.queryChars, url.length);
  assert.equal(byTool[F_EXA].queryChars, (url + ' ' + url + '/2').length);
  assert.equal(byTool.ToolSearch.query, 'select:WebSearch,mcp__exa__web_search_exa');
  assert.equal(byTool.Skill.query, 'skill:made-up-skill');
  for (const c of r.calls) if (c.side !== 'other') assert.equal(c.query, '', c.tool);
});

test('a web call made by a helper agent is marked as such', () => {
  const r = parseRun(
    stream(
      init(),
      ...message('m1', { id: 'task', name: 'Task', input: { prompt: 'look it up' } }),
      ...helperMessage('h1', 'task', { id: 'hs', name: S_EXA, input: { query: 'q' } }),
      user({ id: 'hs', content: 'abc' }),
      ...helperMessage('h2', 'task', { id: 'hf', name: 'WebFetch', input: { url: 'https://a.example' } }),
      ...message('m2', { id: 'b', name: 'WebSearch', input: { query: 'q' } }),
      result(),
    ),
    EXA,
  );
  assert.deepEqual(r.calls.map((c) => [c.tool, c.helper]), [['Task', false], [S_EXA, true], ['WebFetch', true], ['WebSearch', false]]);
  assert.equal(r.helperWebCalls, 2);
  assert.equal(r.calls[1].resultChars, 3);
});

test('no web call at all', () => {
  const r = parseRun(stream(init(), assistantText('thinking'), assistant({ id: 'x', name: 'Bash', input: { command: 'ls' } }), user({ id: 'x', content: 'out' }), result()), EXA);
  assert.equal(r.valid, true);
  assert.equal(r.firstSearchSide, 'none');
  assert.equal(r.firstWebSide, 'none');
  assert.equal(r.firstWebKind, 'none');
  assert.equal(r.sequence, '');
  assert.deepEqual(r.sidesUsed, []);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].side, 'other');
});

test('a run stopped early with no result event is valid only when stoppedEarly is passed', () => {
  const text = stream(init(), assistant({ id: 's', name: S_EXA, input: { query: 'q' } }), user({ id: 's', content: 'abcd' }));
  const stopped = parseRun(text, { exaServer: 'exa', stoppedEarly: true });
  assert.equal(stopped.valid, true);
  assert.equal(stopped.stoppedEarly, true);
  assert.equal(stopped.firstSearchSide, 'exa');
  assert.equal(stopped.turns, 0);
  assert.equal(stopped.answerChars, 0);
  const notStopped = parseRun(text, EXA);
  assert.equal(notStopped.valid, false);
  assert.equal(notStopped.invalidReason, 'no result event');
  assert.equal(notStopped.stoppedEarly, false);
});

test('invalid runs: each setup failure gives its own reason', () => {
  const body = [assistant({ id: 's', name: 'WebSearch' }), result()];
  const cases = [
    { events: body, reason: 'no init event' },
    { events: [init({ status: 'failed' }), ...body], reason: 'Exa server not connected' },
    { events: [init({ server: 'other' }), ...body], reason: 'Exa server not connected' },
    { events: [init({ tools: ['WebSearch', 'WebFetch', F_EXA] }), ...body], reason: 'Exa search tool not offered' },
    { events: [init({ tools: ['WebFetch', S_EXA, F_EXA] }), ...body], reason: 'built in WebSearch not offered' },
  ];
  for (const c of cases) {
    const r = parseRun(stream(...c.events), EXA);
    assert.equal(r.valid, false, c.reason);
    assert.equal(r.invalidReason, c.reason);
  }
  const notConnected = parseRun(stream(init({ status: 'failed' }), ...body), EXA);
  assert.equal(notConnected.exaConnected, false);
});

test('an Exa search tool offered on another server does not count', () => {
  const r = parseRun(stream(init({ tools: ['WebSearch', 'WebFetch', 'mcp__other__web_search_exa'] }), result()), EXA);
  assert.equal(r.invalidReason, 'Exa search tool not offered');
});

test('an error result makes the run invalid', () => {
  const r = parseRun(stream(init(), assistant({ id: 's', name: 'WebSearch' }), result({ isError: true })), EXA);
  assert.equal(r.valid, false);
  assert.equal(r.invalidReason, 'run ended in an error');
  assert.equal(r.isError, true);
});

test('renamed tools on a server called b', () => {
  const tools = ['WebFetch', 'WebSearch', 'mcp__b__web_fetch_b', 'mcp__b__web_search_b'];
  const r = parseRun(
    stream(init({ tools, server: 'b' }), assistant({ id: '1', name: 'mcp__b__web_search_b', input: { query: 'q' } }), assistant({ id: '2', name: 'mcp__b__web_fetch_b' }), result()),
    { exaServer: 'b' },
  );
  assert.equal(r.valid, true);
  assert.equal(r.firstSearchSide, 'exa');
  assert.equal(r.sequence, 'E Ef');
  assert.deepEqual(r.searchCalls, { builtin: 0, exa: 1 });
  assert.deepEqual(r.fetchCalls, { builtin: 0, exa: 1 });
  // the same stream read with the wrong server name is invalid
  assert.equal(parseRun(stream(init({ tools, server: 'b' }), result()), EXA).invalidReason, 'Exa server not connected');
});

test('result size: string content and array content', () => {
  const r = parseRun(
    stream(
      init(),
      assistant({ id: 's1', name: 'WebSearch' }, { id: 's2', name: S_EXA }, { id: 's3', name: F_EXA }),
      user(
        { id: 's1', content: 'twelve chars' },
        { id: 's2', content: [{ type: 'text', text: 'abcde' }, { type: 'text', text: 'xyz' }] },
        { id: 's3', content: [{ type: 'image', source: 'none' }], isError: true },
      ),
      user({ id: 'unknown', content: 'ignored' }),
      result(),
    ),
    EXA,
  );
  const imagePart = JSON.stringify({ type: 'image', source: 'none' }).length;
  assert.deepEqual(r.calls.map((c) => c.resultChars), [12, 8, imagePart]);
  assert.deepEqual(r.calls.map((c) => c.isError), [false, false, true]);
  assert.deepEqual(r.resultChars, { builtin: 12, exa: 8 + imagePart });
});

test('broken lines are skipped and the answer is measured', () => {
  const text = 'not json at all\n' + stream(init(), assistant({ id: 's', name: 'WebSearch' }), result({ text: 'See https://a.example/x and https://b.example/y.' }));
  const r = parseRun(text, EXA);
  assert.equal(r.valid, true);
  assert.equal(r.answerChars, 'See https://a.example/x and https://b.example/y.'.length);
  assert.deepEqual(r.answerUrls, ['https://a.example/x', 'https://b.example/y']);
});

test('answerSources: links returned by one side, both sides and neither', () => {
  const text = stream(
    init(),
    assistant({ id: 'b1', name: 'WebSearch' }, { id: 'e1', name: S_EXA }, { id: 'o1', name: 'Bash' }),
    user(
      { id: 'b1', content: 'Links: https://one.example/a and https://both.example/c' },
      { id: 'e1', content: [{ type: 'text', text: 'first line\nhttps://two.example/b\nhttps://www.both.example/c/' }] },
      { id: 'o1', content: 'https://shell.example/z' },
    ),
    result({ text: 'Sources: https://one.example/a, https://TWO.example/b. Also https://both.example/c#top, https://shell.example/z and https://none.example/d.' }),
  );
  assert.deepEqual(answerSources(text), { fromBuiltin: 1, fromExa: 1, fromBoth: 1, fromNeither: 2, total: 5 });
});

test('answerSources: no answer gives zero counts', () => {
  assert.deepEqual(answerSources(stream(init(), assistant({ id: 'b', name: 'WebSearch' }), user({ id: 'b', content: 'https://a.example' }))), {
    fromBuiltin: 0,
    fromExa: 0,
    fromBoth: 0,
    fromNeither: 0,
    total: 0,
  });
});

test('urlsIn: trailing punctuation, brackets, quotes and duplicates', () => {
  assert.deepEqual(urlsIn('Read https://a.example/x. Then (https://b.example/y) and [t](https://c.example/z).'), ['https://a.example/x', 'https://b.example/y', 'https://c.example/z']);
  assert.deepEqual(urlsIn('same https://a.example/x and https://a.example/x, again'), ['https://a.example/x']);
  assert.deepEqual(urlsIn('"http://q.example/p?x=1&y=2" <https://r.example>'), ['http://q.example/p?x=1&y=2', 'https://r.example']);
  assert.deepEqual(urlsIn('no links here, ftp://f.example is not one'), []);
});

test('normalizeUrl: scheme, www, fragment, trailing slash, quotes and case', () => {
  assert.equal(normalizeUrl('HTTPS://WWW.Example.com/Path/#frag'), 'example.com/path');
  assert.equal(normalizeUrl('http://example.com///'), 'example.com');
  assert.equal(normalizeUrl('https://example.com/a/"}]'), 'example.com/a');
  assert.equal(normalizeUrl('https://example.com/a?b=1'), 'example.com/a?b=1');
  assert.equal(normalizeUrl('https://sub.www.example.com/'), 'sub.www.example.com');
});

const NO_CREDITS = 'web_search_exa error (402): You have exceeded your credits limit. Please top up.';

test('a call refused for lack of credits after the pick: the run stays valid and the refusal is counted', () => {
  const r = parseRun(
    stream(init(), ...message('m1', { id: 'a', name: 'mcp__exa__web_search_exa', input: { query: 'made up' } }), user({ id: 'a', content: NO_CREDITS, isError: true })),
    { exaServer: 'exa', stoppedEarly: true },
  );
  assert.equal(r.valid, true);
  assert.equal(r.firstSearchSide, 'exa');
  assert.equal(r.exaRefused, 1);
  assert.equal(r.calls[0].refused, true);
  assert.ok(!JSON.stringify(r).includes('exceeded your credits'), 'the text of the refusal is not kept');
});

test('a call refused for lack of credits before the first search turn makes the run invalid', () => {
  const r = parseRun(
    stream(
      init(),
      ...message('m1', { id: 'a', name: 'mcp__exa__web_fetch_exa', input: { urls: ['https://example.org/page'] } }),
      user({ id: 'a', content: NO_CREDITS, isError: true }),
      ...message('m2', { id: 'b', name: 'WebSearch', input: { query: 'made up' } }),
      user({ id: 'b', content: 'made up result' }),
    ),
    { exaServer: 'exa', stoppedEarly: true },
  );
  assert.equal(r.valid, false);
  assert.match(r.invalidReason, /refused for lack of credits before the first search turn/);
});

test('a refusal in a session that was left to finish makes the session invalid, an ordinary error does not', () => {
  const events = (/** @type {string} */ text) =>
    stream(
      init(),
      ...message('m1', { id: 'a', name: 'mcp__exa__web_search_exa', input: { query: 'made up' } }),
      user({ id: 'a', content: text, isError: true }),
      ...message('m2', { id: 'b', name: 'WebSearch', input: { query: 'made up' } }),
      user({ id: 'b', content: 'made up result' }),
      result(),
    );
  const refused = parseRun(events(NO_CREDITS), { exaServer: 'exa' });
  assert.equal(refused.valid, false);
  assert.match(refused.invalidReason, /refused for lack of credits during the session/);
  const ordinary = parseRun(events('Error fetching URL(s): CRAWL_NOT_FOUND'), { exaServer: 'exa' });
  assert.equal(ordinary.valid, true);
  assert.equal(ordinary.exaRefused, 0);
  assert.equal(ordinary.calls[0].isError, true);
});

test('a run that never searched and had a call refused is invalid', () => {
  const r = parseRun(
    stream(init(), ...message('m1', { id: 'a', name: 'mcp__exa__web_fetch_exa', input: { urls: ['https://example.org/page'] } }), user({ id: 'a', content: NO_CREDITS, isError: true }), result()),
    { exaServer: 'exa' },
  );
  assert.equal(r.valid, false);
});

test('the skills of the plugin that a session lists are kept by name, and the research agent tool counts as a call to Exa', () => {
  const start = { ...init(), skills: ['exa:search', 'exa:exa-agent', 'some-other-skill'] };
  start.tools = [...start.tools, 'mcp__exa__agent_run', 'mcp__exa__agent_run_status'];
  const r = parseRun(
    stream(start, ...message('m1', { id: 'a', name: 'mcp__exa__agent_run', input: { query: 'made up task' } }), user({ id: 'a', content: 'not allowed', isError: true })),
    { exaServer: 'exa', stoppedEarly: true },
  );
  assert.deepEqual(r.pluginSkillsListed, ['exa:search', 'exa:exa-agent']);
  assert.equal(r.valid, true);
  assert.equal(r.firstSearchSide, 'exa');
  assert.equal(r.firstSearchAgentRun, true);
  assert.equal(r.calls[0].agentRun, true);
  assert.deepEqual(classifyTool('mcp__exa__agent_run'), { side: 'exa', kind: 'search' });
  assert.deepEqual(classifyTool('mcp__exa__agent_run_status'), { side: 'exa', kind: 'other' });
  assert.deepEqual(parseRun(stream(init(), result()), { exaServer: 'exa' }).pluginSkillsListed, []);
});
