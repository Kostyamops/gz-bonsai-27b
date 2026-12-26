import { localRoute } from '../../src/actionRouter.ts';

// Exercise application routing and send the selected read to the loopback fixture.
// This driver does not exercise the native transport or the UI.
export async function runCase({ prompt, enabled, endpoints }) {
  const decision = enabled ? localRoute(prompt) : { route: 'chat' };
  const names = { itmo: 'list_classes', calendar: 'list_events', notion: 'search' };
  if (Object.hasOwn(names, decision.route)) {
    const response = await fetch(endpoints[decision.route], { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: names[decision.route], arguments: {} } }) });
    if (!(await response.json()).result) throw new Error('Fixture call failed');
  }
  return { route: decision.route };
}
