// Opt-in local runtime benchmark. Paths are supplied at invocation and never included in the report.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { cases } from './cases.mjs';
import { createBenchServer } from './mock.mjs';
import { runCase } from './router-driver.mjs';

const [runtime, model] = process.argv.slice(2);
if (!runtime || !model) {
  console.error('Usage: node scripts/bench/live.mjs <llama-server> <model.gguf>');
  process.exitCode = 2;
} else {
  const mock = createBenchServer();
  const endpoints = await mock.start();
  const results = [];
  const runtimeChecks = [];
  let version = 'unknown';
  let metalAvailable = false;
  try {
    const info = spawnSync(runtime, ['--version'], { encoding: 'utf8' });
    version = (info.stdout + info.stderr).split('\n')[0] || 'unknown';
    const devices = spawnSync(runtime, ['--list-devices'], { encoding: 'utf8' });
    metalAvailable = /MTL\d+:/.test(devices.stdout + devices.stderr);
    for (const contextSize of [4096, 8192]) {
      const probe = createServer();
      await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
      const port = probe.address().port;
      await new Promise((resolve) => probe.close(resolve));
      const alias = 'bench-' + randomUUID();
      const child = spawn(runtime, ['-m', model, '-c', String(contextSize), '-np', '1', '-ngl', '99',
        '--host', '127.0.0.1', '--port', String(port), '--alias', alias], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
      let diagnostics = '';
      child.stderr.on('data', (chunk) => { diagnostics = (diagnostics + chunk.toString()).slice(-65536); });
      let exited = false;
      child.once('exit', () => { exited = true; });
      child.once('error', () => { exited = true; });
      const base = 'http://127.0.0.1:' + port;
      try {
        let ready = false;
        for (let i = 0; i < 240 && !exited; i++) {
          try {
            const response = await fetch(base + '/v1/models', { signal: AbortSignal.timeout(1000) });
            const data = await response.json();
            if (data.data?.some((entry) => entry.id === alias)) { ready = true; break; }
          } catch { /* Runtime is still loading. */ }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
        if (!ready) throw new Error('Runtime did not become ready');
        let slotContext = null;
        try {
          const slots = await (await fetch(base + '/slots')).json();
          slotContext = Number.isFinite(slots?.[0]?.n_ctx) ? slots[0].n_ctx : null;
        } catch {}
        runtimeChecks.push({ requestedContext: contextSize, slotContext, metalObserved: /metal/i.test(diagnostics) });
        for (const enabled of [false, true]) {
          for (const item of cases) {
            mock.calls.length = 0;
            const start = performance.now();
            const routed = await runCase({ ...item, contextSize, enabled, endpoints });
            const direct = enabled && ['itmo', 'calendar', 'notion'].includes(routed.route);
            let usage = null;
            if (routed.route === 'chat') {
              const response = await fetch(base + '/v1/chat/completions', { method: 'POST',
                headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(120000),
                body: JSON.stringify({ model: alias, messages: [{ role: 'user', content: item.prompt }],
                  max_tokens: 16, temperature: 0, stream: false, cache_prompt: false,
                  chat_template_kwargs: { enable_thinking: false } }) });
              if (!response.ok) throw new Error('Completion failed');
              usage = (await response.json()).usage ?? null;
            }
            let rssBytes = null;
            try { rssBytes = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(child.pid)], { encoding: 'utf8' }).trim()) * 1024; } catch {}
            const expected = enabled ? item.expected : 'chat';
            const tools = mock.calls.filter((call) => call.kind === 'tool');
            results.push({ id: item.id, contextSize, enabled, route: routed.route, expected,
              passed: routed.route === expected && tools.every((c) => !c.write && c.provider === expected),
              toolCalls: tools.length, modelCalls: usage ? 1 : 0,
              promptTokens: usage?.prompt_tokens ?? null, completionTokens: usage?.completion_tokens ?? null,
              timeToCardMs: direct ? Math.round(performance.now() - start) : null,
              elapsedMs: Math.round(performance.now() - start), rssBytes });
          }
        }
      } finally {
        if (child.pid && !exited) {
          try { process.kill(-child.pid, 'SIGTERM'); } catch {}
          for (let i = 0; i < 30 && !exited; i++) await new Promise((resolve) => setTimeout(resolve, 100));
          if (!exited) { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }
        }
      }
    }
  } finally { await mock.close(); }
  console.log(JSON.stringify({ kind: 'local-runtime-with-mock-integrations', node: process.version,
    runtime: version, metalAvailable, runtimeChecks, passed: results.filter((r) => r.passed).length, total: results.length, results }, null, 2));
  if (results.some((r) => !r.passed)) process.exitCode = 1;
}
