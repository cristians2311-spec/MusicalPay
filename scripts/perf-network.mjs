// Optional local probe: node --import ./scripts/perf-network.mjs node_modules/next/dist/bin/next start
// Logs only API resource names, status and elapsed time. Never URLs, filters,
// cookies, tokens, row values or response bodies. Does not change fetch/cache.
import { subscribe } from 'node:diagnostics_channel';
import { appendFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

mkdirSync('.perf', { recursive: true });
const requests = new WeakMap();
const incoming = new WeakMap();
subscribe('http.server.request.start', ({ request }) => {
  incoming.set(request, performance.now());
});
subscribe('http.server.response.finish', ({ request, response }) => {
  if (incoming.get(request) === undefined) return;
  const resource = request.url.split('?')[0];
  if (resource.startsWith('/_next')) return;
  appendFileSync('.perf/http.jsonl', JSON.stringify({ resource, ms: performance.now() - incoming.get(request), status: response.statusCode, rsc: request.headers.rsc === '1', prefetch: request.headers['next-router-prefetch'] === '1' }) + '\n');
});
subscribe('undici:request:create', ({ request }) => {
  const resource = request.path.split('?')[0];
  if (!/^\/(rest\/v1\/[a-z_]+|auth\/v1\/user)$/.test(resource)) return;
  requests.set(request, { resource, started: performance.now(), method: request.method });
});
subscribe('undici:request:headers', ({ request, response }) => {
  const timing = requests.get(request);
  if (!timing) return;
  appendFileSync('.perf/network.jsonl', JSON.stringify({ ...timing, ms: performance.now() - timing.started, status: response.statusCode }) + '\n');
});
