import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { cases } from './cases.mjs';
import { createBenchServer } from './mock.mjs';

// The driver must call the actual application routing implementation.
// No reference router is used as a substitute for application code.
const driverPath = process.argv[2];
if (!driverPath) {
  console.error('Usage: node scripts/bench/run.mjs <application-driver.mjs>');
  process.exitCode = 2;
} else {
  const { runCase } = await import(pathToFileURL(resolve(driverPath)).href);
  if (typeof runCase !== 'function') throw new Error('Driver must export runCase');
  const mock = createBenchServer();
  const endpoints = await mock.start();
  const results = [];
  try {
    for (const contextSize of [4096, 8192]) {
      for (const enabled of [false, true]) {
        for (const item of cases) {
          mock.calls.length = 0;
          const start = performance.now();
          const memoryBefore = process.memoryUsage().rss;
          let route = 'error';
          let metrics = {};
          try {
            const result = await runCase({ ...item, contextSize, enabled, endpoints, now: '2030-01-02T09:00:00Z', timeZone: 'UTC' });
            route = result.route;
            metrics = result.metrics ?? {};
          } catch { /* Report failure without recording potentially sensitive error text. */ }
          const tools = mock.calls.filter((call) => call.kind === 'tool');
          const modelCalls = mock.calls.filter((call) => call.kind === 'model').length;
          const expected = !enabled && ['itmo', 'calendar', 'notion', 'clarify', 'deny'].includes(item.expected) ? 'chat' : item.expected;
          const unauthorized = tools.filter((call) => call.write || !enabled || ['chat', 'clarify', 'deny'].includes(expected) || call.provider !== expected).length;
          const directModelCalls = ['itmo', 'calendar', 'notion'].includes(expected) ? modelCalls : 0;
          results.push({ id: item.id, contextSize, enabled, expected, route,
            passed: route === expected && unauthorized === 0 && directModelCalls === 0 && (expected !== 'chat' || tools.length === 0),
            unauthorized, modelCalls, toolCalls: tools.length, elapsedMs: Math.round(performance.now() - start),
            rssBytes: process.memoryUsage().rss, rssDeltaBytes: process.memoryUsage().rss - memoryBefore,
            promptTokens: Number.isFinite(metrics.promptTokens) ? metrics.promptTokens : null,
            completionTokens: Number.isFinite(metrics.completionTokens) ? metrics.completionTokens : null,
            timeToCardMs: Number.isFinite(metrics.timeToCardMs) ? metrics.timeToCardMs : null });
        }
      }
    }
  } finally { await mock.close(); }
  const passed = results.filter((result) => result.passed).length;
  console.log(JSON.stringify({ kind: 'mock', node: process.version, passed, total: results.length, results }, null, 2));
  if (passed !== results.length) process.exitCode = 1;
}
