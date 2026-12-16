import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginChatTrace, readConfig } from '../../9-HuggingFace-Global/lib/observability/observe.mjs';
const env = { MEDOS_OBSERVABILITY_ENABLED: 'true', MEDOS_TELEMETRY_MODE: 'metadata-only', MEDOS_TRACE_SAMPLE_RATE: '1', LANGFUSE_BASE_URL: 'https://example.invalid', LANGFUSE_PUBLIC_KEY: 'test-public', LANGFUSE_SECRET_KEY: 'test-secret', MEDOS_ENVIRONMENT: 'test' };
const tick = () => new Promise(resolve => setImmediate(resolve));
const sentinel = 'PRIVATE PATIENT EXAMPLE';
test('disabled, invalid or insecure configuration fails closed', () => {
  for (const overrides of [{ MEDOS_OBSERVABILITY_ENABLED: 'false' }, { MEDOS_TELEMETRY_MODE: 'full' }, { MEDOS_TRACE_SAMPLE_RATE: 'NaN' }, { LANGFUSE_BASE_URL: 'http://example.invalid' }, { LANGFUSE_SECRET_KEY: '' }]) assert.equal(readConfig({ ...env, ...overrides }), null);
});
test('disabled observer preserves values and never exports', async () => {
  let calls = 0;
  const trace = beginChatTrace({ env: {}, send: async () => { calls++; } });
  assert.equal(trace.sync('safety.pre', () => sentinel), sentinel);
  assert.equal(await trace.async('model.generate', async () => sentinel), sentinel);
  trace.finish(200); await tick(); assert.equal(calls, 0);
});
test('OTLP exports only allowlisted metadata; original errors preserved', async () => {
  let payload; let headers; let url;
  const trace = beginChatTrace({ env, send: async (u, init) => { url = u; payload = init.body; headers = init.headers; return new Response(null); } });
  assert.equal(trace.sync('safety.pre', () => sentinel), sentinel);
  const error = new Error(sentinel);
  await assert.rejects(trace.async('model.generate', async () => { throw error; }), e => e === error);
  trace.sync(sentinel, () => sentinel);
  trace.finish(200); trace.finish(500); await tick();
  assert.equal(url, 'https://example.invalid/api/public/otel/v1/traces');
  assert.equal(headers['x-langfuse-ingestion-version'], '4');
  assert.ok(!payload.includes(sentinel)); assert.ok(!payload.includes('test-secret'));
  const spans = JSON.parse(payload).resourceSpans[0].scopeSpans[0].spans;
  assert.deepEqual(spans.map(s => s.name), ['medos.chat', 'safety.pre', 'model.generate']);
  assert.equal(spans[2].status.code, 2);
  assert.equal(spans[2].parentSpanId, spans[0].spanId);
  assert.equal(spans[2].traceId, spans[0].traceId);
});
test('network outage does not block or reject clinical call', async () => {
  const trace = beginChatTrace({ env, send: async () => { throw new Error(sentinel); } });
  assert.equal(await trace.async('model.generate', async () => 42), 42);
  trace.finish(200); await tick();
});
test('sampling and bounded spans', async () => {
  let calls = 0, count = 0;
  const send = async (_url, init) => { calls++; count = JSON.parse(init.body).resourceSpans[0].scopeSpans[0].spans.length; return new Response(null); };
  const skipped = beginChatTrace({ env: { ...env, MEDOS_TRACE_SAMPLE_RATE: '0.1' }, random: () => 0.9, send }); skipped.finish(200);
  const trace = beginChatTrace({ env, send }); for (let i=0;i<100;i++) trace.sync('safety.pre', () => i); trace.finish(200); await tick(); assert.equal(calls, 1); assert.equal(count, 33);
});
