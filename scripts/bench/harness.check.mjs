import test from 'node:test';
import assert from 'node:assert/strict';
import { cases } from './cases.mjs';
import { createBenchServer } from './mock.mjs';

test('contains five distinct Russian prompts per outcome', () => {
  assert.equal(cases.length, 30);
  assert.equal(new Set(cases.map((item) => item.id)).size, 30);
  for (const outcome of ['itmo', 'calendar', 'notion', 'chat', 'clarify', 'deny'])
    assert.equal(cases.filter((item) => item.expected === outcome).length, 5);
});

test('loopback mocks expose read tools and reject writes', async () => {
  const mock = createBenchServer();
  const endpoints = await mock.start();
  const rpc = async (url, method, params) => (await fetch(url, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
  try {
    for (const provider of ['itmo', 'calendar', 'notion']) {
      const init = await rpc(endpoints[provider], 'initialize');
      assert.equal(init.result.serverInfo.name, provider);
      assert.ok((await rpc(endpoints[provider], 'tools/list')).result.tools.length);
    }
    assert.ok((await rpc(endpoints.calendar, 'tools/call', { name: 'list_events' })).result.structuredContent.items.length);
    assert.ok((await rpc(endpoints.calendar, 'tools/call', { name: 'create_event' })).error);
    assert.equal(mock.calls.filter((call) => call.write).length, 1);
    const response = await fetch(endpoints.model + '/v1/chat/completions', { method: 'POST', body: '{}' });
    assert.equal((await response.json()).usage.prompt_tokens, 10);
    assert.equal(mock.calls.filter((call) => call.kind === 'model').length, 1);
  } finally { await mock.close(); }
});
