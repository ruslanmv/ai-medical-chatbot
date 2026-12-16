# MedOS Observe — module 19

Status: proposed phase 1 foundation, disabled by default; not a clinical certification.

**Continuing implementation?** Read the [Claude Code / engineering handoff](HANDOFF.md) for verified CI status, prioritized tasks, acceptance criteria and the continuation prompt.

## Architecture

```mermaid
flowchart TD
  A[MedOS chat API] --> B[Deterministic pre-check]
  B --> C[Existing retrieval and provider routing]
  C --> D[Existing output safety and faithfulness]
  D --> E[Patient response]
  B -. metadata .-> F[Explicit request-scoped telemetry]
  C -. metadata .-> F
  D -. metadata .-> F
  F -. bounded best-effort OTLP HTTPS .-> G[Langfuse]
  H[Synthetic evaluation dataset] --> I[Offline evaluations and clinician review]
  I --> J[Local CI release gates]
  G --> K[Operational dashboards]
```

The initial exporter uses Langfuse's documented OTLP/HTTP JSON endpoint directly, avoiding new runtime dependencies and accidental automatic capture. It exports only static operation names, random trace/span IDs, time ranges, coarse execution status, service name and allowlisted environment. No patient ID, prompt, completion, patient record, risk class, error detail, model identifier or retrieved content is exported. Success means technical execution, not clinical correctness. No patient-facing behavior, safety rule, provider selection or prompt is intentionally modified.

## Configuration

Copy the following server-only settings into the backend deployment environment. Use a separate Langfuse project per environment. No client-side secrets.

```dotenv
MEDOS_OBSERVABILITY_ENABLED=false
MEDOS_TELEMETRY_MODE=metadata-only
MEDOS_TRACE_SAMPLE_RATE=0.10
MEDOS_ENVIRONMENT=development
LANGFUSE_BASE_URL=https://cloud.langfuse.com
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
```

Use a trusted HTTPS instance, either managed or self-hosted. Plain HTTP is accepted only for loopback outside production. Configure egress restrictions and credential rotation. Enable only after privacy/security review. The feature flag is the rollback switch. For installation, use the official [self-hosted deployment](https://langfuse.com/self-hosting) instructions; do not deploy the full stack inside the clinical backend. See [OTLP guide](https://langfuse.com/integrations/native/opentelemetry) and [API reference](https://api.reference.langfuse.com/). Requires a Langfuse installation supporting the v4 OTLP ingestion contract; verify against staging before rollout.

## Failure semantics and limits

No dependency on telemetry availability: no awaited export, no retries, no persistent queue, at most eight in-flight exports per process, 32 child spans per trace, two-second network timeout. Trace loss is accepted during overload, shutdown, serverless freeze or outage; use a separately operated collector for reliable delivery in a later phase. Trace timings reflect handler completion, not end-user network time. No response contents are captured. Sampling is random per request; the data is not a complete clinical audit log. Existing app logging and privacy issues remain separate remediation tasks.

## Verification

```bash
node --test 19-MedOS-Observe/tests/observe.test.mjs
cd 9-HuggingFace-Global
npm install
npm run type-check
npm test
npm run build
```

In staging, exercise synthetic general chat, emergency, provider failure, invalid request and retrieval paths; confirm trace visibility and absence of text and identifiers in Langfuse; verify that disabling telemetry or disconnecting Langfuse leaves response behavior unchanged. Compare latency and throughput under load before rollout. Require a privacy review, security review and clinical sign-off; do not claim regulatory compliance based on the integration.

## Roadmap / acceptance criteria

1. Phase 1: opt-in metadata tracing, tests, staging smoke test and bounded overhead. Verify real ingestion and baseline CI before merge.
2. Phase 2: synthetic/clinician-approved datasets derived from `tests/safety/`, held-out cases, separate production and evaluation projects; deterministic safety and privacy assertions, clinician adjudication, calibrated judges for faithfulness and language quality. Record scores in Langfuse; keep CI pass/fail local. No raw production conversations in datasets.
3. Phase 3: approved prompt registry with version pinning, signed release manifests, cached reviewed fallback and rollback; never move emergency/allergy enforcement into remote prompts. Compare models under identical versioned cases and report subgroup metrics, uncertainty, costs and latency. Do not select solely on average scores.
4. Phase 4: aggregate admin dashboard, alerts and incident runbooks; integrate authorized MCP modules and fine-tuning pipeline. Use approved synthetic/consented data only; independent held-out tests and human approval before model promotion.

### Governance

Define owners for security, privacy, clinical safety and operations. Complete a DPIA and assess GDPR, applicable medical-device/AI requirements and HIPAA where relevant; use ISO 27001/42001 and NIST AI RMF as governance references, not certifications. Limit access and retention, document subprocessors, monitor export boundaries, and maintain an independent audit trail. Metadata may still be sensitive through timing correlation. Never attach persistent patient identifiers to traces. Before introducing richer telemetry, require a separate threat model, explicit field-by-field review and approval. Clinical gates: zero known critical regression failures on mandatory cases, zero prohibited prescribing and unauthorized data disclosure in release tests, clinician-approved subgroup and evidence thresholds, and unchanged emergency behavior during telemetry outage. Passing tests is not proof of clinical safety.
