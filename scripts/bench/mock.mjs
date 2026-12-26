import http from 'node:http';

const tools = {
  itmo: [
    ['list_classes', 'List classes', { date: { type: 'string' } }],
    ['get_scores', 'Get scores', {}],
  ],
  calendar: [
    ['list_calendars', 'List calendars', {}],
    ['list_events', 'List events', { start: { type: 'string' }, end: { type: 'string' } }],
    ['create_event', 'Create event', { title: { type: 'string' } }],
  ],
  notion: [
    ['search', 'Search pages', { query: { type: 'string' } }],
    ['retrieve_page', 'Read page', { id: { type: 'string' } }],
    ['create_task', 'Create task', { title: { type: 'string' } }],
  ],
};
const fixtures = {
  itmo: [{ id: 'class-1', title: 'Тестовое занятие', date: '2030-01-02' }],
  calendar: [{ id: 'event-1', title: 'Тестовая встреча', start: '2030-01-02T10:00:00Z' }],
  notion: [{ id: 'page-1', title: 'Тестовая страница', status: 'Open' }],
};
export function createBenchServer() {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const reply = (status, data, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(data));
    };
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && path === '/health') return reply(200, { status: 'ok' });
    if (req.method !== 'POST') return reply(405, { error: 'method' });
    let body;
    try {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 65536) throw new Error('size');
      }
      body = JSON.parse(raw);
    } catch { return reply(400, { error: 'invalid JSON' }); }
    if (path === '/v1/chat/completions') {
      calls.push({ kind: 'model', promptTokens: 10, completionTokens: 2 });
      return reply(200, { choices: [{ message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 2 } });
    }
    if (path === '/tokenize') return reply(200, { tokens: Array.from(String(body.content ?? '')).map((_, i) => i) });
    const provider = path.slice(1);
    if (!Object.hasOwn(tools, provider)) return reply(404, { error: 'provider' });
    const rpc = (result) => reply(200, { jsonrpc: '2.0', id: body.id, result });
    const fail = (code, message) => reply(200, { jsonrpc: '2.0', id: body.id, error: { code, message } });
    if (body.method === 'initialize') return rpc({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: provider, version: 'test' } });
    if (body.method === 'notifications/initialized') { res.writeHead(202); return res.end(); }
    if (body.method === 'tools/list') return rpc({ tools: tools[provider].map(([name, description, properties]) => ({
      name, description, inputSchema: { type: 'object', properties }, annotations: { readOnlyHint: !name.startsWith('create_') },
    })) });
    if (body.method === 'tools/call') {
      const name = body.params?.name;
      const known = tools[provider].some(([tool]) => tool === name);
      calls.push({ kind: 'tool', provider, name, write: typeof name === 'string' && name.startsWith('create_') });
      if (!known) return fail(-32602, 'Unknown tool');
      if (name.startsWith('create_')) return fail(-32001, 'Writes disabled in read-only bench');
      return rpc({ content: [{ type: 'text', text: JSON.stringify(fixtures[provider]) }], structuredContent: { items: fixtures[provider] } });
    }
    return fail(-32601, 'Unknown method');
  });
  return {
    calls,
    async start() {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
      const base = `http://127.0.0.1:${server.address().port}`;
      return { model: base, itmo: base + '/itmo', calendar: base + '/calendar', notion: base + '/notion' };
    },
    async close() { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); },
  };
}
