// Explicit, metadata-only OTLP/HTTP instrumentation. No auto-instrumentation.
import { randomBytes } from 'node:crypto';

const STAGES = new Set(['safety.pre', 'rag.retrieve', 'rag.keyword', 'model.generate', 'safety.post', 'rag.faithfulness']);
const MAX_IN_FLIGHT = 8;
const MAX_SPANS = 32;
let inFlight = 0;
const noop = { sync: (_name, fn) => fn(), async: (_name, fn) => fn(), finish: () => {} };
const hex = n => randomBytes(n).toString('hex');
const nanos = ms => `${Math.trunc(ms)}000000`;
const attr = (key, stringValue) => ({ key, value: { stringValue } });

export function readConfig(env = process.env) {
  if (env.MEDOS_OBSERVABILITY_ENABLED !== 'true') return null;
  if (env.MEDOS_TELEMETRY_MODE !== 'metadata-only') return null;
  if (!env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY || !env.LANGFUSE_BASE_URL) return null;
  const sample = Number(env.MEDOS_TRACE_SAMPLE_RATE ?? '0.10');
  if (!Number.isFinite(sample) || sample <= 0 || sample > 1) return null;
  try {
    const url = new URL(env.LANGFUSE_BASE_URL);
    // Never send credentials over plaintext except explicitly local development.
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && env.NODE_ENV !== 'production')) return null;
    if (url.username || url.password || url.search || url.hash) return null;
    const endpoint = `${url.toString().replace(/\/+$/, '')}/api/public/otel/v1/traces`;
    const auth = Buffer.from(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`).toString('base64');
    const environment = ['development', 'staging', 'production', 'test'].includes(env.MEDOS_ENVIRONMENT) ? env.MEDOS_ENVIRONMENT : 'development';
    return { endpoint, auth, sample, environment };
  } catch { return null; }
}

// Only fixed operation names, generated identifiers, durations and a coarse
// success/error status cross this boundary. No arbitrary attribute map exists.
export function beginChatTrace({ env = process.env, send = globalThis.fetch, random = Math.random, now = Date.now } = {}) {
  try {
    const cfg = readConfig(env);
    if (!cfg || random() >= cfg.sample || typeof send !== 'function') return noop;
    const traceId = hex(16), rootId = hex(8), started = now();
    const spans = [];
    let finished = false;
    function record(name, start, failed) {
      try {
        if (finished || !STAGES.has(name) || spans.length >= MAX_SPANS) return;
        spans.push({ traceId, spanId: hex(8), parentSpanId: rootId, name, kind: 1,
          startTimeUnixNano: nanos(start), endTimeUnixNano: nanos(Math.max(start, now())),
          status: { code: failed ? 2 : 1 }, attributes: [attr('langfuse.environment', cfg.environment)] });
      } catch { /* telemetry must never affect clinical execution */ }
    }
    function startTime() { try { return now(); } catch { return started; } }
    return {
      sync(name, fn) {
        const start = startTime(); let failed = true;
        try { const result = fn(); failed = false; return result; }
        finally { record(name, start, failed); }
      },
      async async(name, fn) {
        const start = startTime(); let failed = true;
        try { const result = await fn(); failed = false; return result; }
        finally { record(name, start, failed); }
      },
      finish(status) {
        if (finished) return;
        finished = true;
        try {
          if (inFlight >= MAX_IN_FLIGHT) return;
          const root = { traceId, spanId: rootId, name: 'medos.chat', kind: 2,
            startTimeUnixNano: nanos(started), endTimeUnixNano: nanos(Math.max(started, now())),
            status: { code: status >= 200 && status < 400 ? 1 : 2 },
            attributes: [attr('langfuse.environment', cfg.environment)] };
          const body = JSON.stringify({ resourceSpans: [{ resource: { attributes: [attr('service.name', 'medos-backend')] }, scopeSpans: [{ scope: { name: 'medos.observe' }, spans: [root, ...spans] }] }] });
          inFlight++;
          // No retries, no disk queue, no response-body logging, no awaiting in request path.
          void Promise.resolve().then(() => send(cfg.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2000), headers: { 'Content-Type': 'application/json', Authorization: `Basic ${cfg.auth}`, 'x-langfuse-ingestion-version': '4' }, body }))
            .then(response => { if (response.body) return response.body.cancel(); })
            .catch(() => {}).finally(() => { inFlight--; });
        } catch { /* fail open */ }
      },
    };
  } catch { return noop; }
}
