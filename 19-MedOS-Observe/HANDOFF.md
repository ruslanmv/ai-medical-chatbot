# MedOS Observe — engineering handoff to Claude Code

**Repository:** ruslanmv/ai-medical-chatbot  
**PR:** https://github.com/ruslanmv/ai-medical-chatbot/pull/51  
**Branch:** feat/medos-observe-langfuse → master  
**Initial implementation:** 76c179a8e4934b5f03a5152e7da4cd7cd03122b0  
**Base reviewed:** beece578aad23958fb08145fa020bbb91ed92cc3  
**Handoff date:** 2026-12-16  
**Status:** Phase 1 implementation foundation; PR open and draft. No production enablement, live ingestion or clinical approval established.

## 0. Start here

```bash
git fetch origin
git switch feat/medos-observe-langfuse
git pull --ff-only origin feat/medos-observe-langfuse
git status
gh pr view 51
gh pr checks 51
```

If using a fresh checkout, use `gh pr checkout 51` instead. Inspect any new commits and existing local changes before editing; do not reset user work. Continue on this PR branch with small commits; do not force-push, merge, or deploy. Read this file, module README, root governance documents and actual source before implementing. Confirm current upstream Langfuse OTLP/SDK contract, version support, and Next.js/Node compatibility against official documentation, not assumptions. Do not require Langfuse credentials for ordinary CI.

## 1. What exists

| File | Purpose |
| --- | --- |
| `19-MedOS-Observe/README.md` | Architecture, configuration, privacy, failure semantics and roadmap |
| `9-HuggingFace-Global/lib/observability/observe.mjs` | Explicit opt-in metadata-only OTLP HTTP exporter |
| `9-HuggingFace-Global/lib/observability/observe.d.mts` | Typed request trace interface |
| `9-HuggingFace-Global/app/api/chat/route.ts` | Request root and safety, retrieval, generation and faithfulness spans |
| `19-MedOS-Observe/tests/observe.test.mjs` | Standalone mocked transport/privacy tests |
| `.github/workflows/medos-observe.yml` | Node 22 standalone test job |

The exporter is not a full SDK installation or clinical evaluation engine. It intentionally has no auto-instrumentation, patient text, model identifiers, risk classes or user identifiers, no retries, no disk queue, and no awaited network export. It uses 32 child spans per trace, eight concurrent exports per process, a two-second timeout and random per-request sampling. Trace status is technical, NOT clinical. Root status is handler HTTP status; fallback answers and early-return card paths may need additional explicitly approved outcome instrumentation later. The trace ends when the handler returns, not after delivery of all response bytes. No live credentials are configured. Remote prompts, score uploads, model arena, dashboards, and fine-tuning loop remain future work.

## 2. CI evidence at initial implementation head

GitHub Actions results observed for 76c179a8 on 2026-12-16:

- PASS: MedOS Observe privacy tests (run 49784786389).
- PASS: CI - MedOS Global (run 49784786159).
- FAIL: safety (run 49784786266). Failed jobs: Golden safety prompts (153376911776), Semgrep SAST (153376911691), npm audit backend (153376911627), npm audit web (153376911722). Gitleaks and the other two dependency-audit jobs passed.

See the [failed run](https://github.com/ruslanmv/ai-medical-chatbot/actions/runs/49784786266). Root causes and whether these failures predate this PR have NOT been established. Passing general CI is not evidence that every manual type-check or clinical check passed. Five standalone tests passed on the earlier prepared bundle and the committed privacy workflow is green. Live Langfuse receipt and full production equivalence remain unverified.

## 3. P0 — finish and harden Phase 1 (before adding features)

- [ ] Inspect the four failed safety jobs, including logs/annotations (`gh run view 49784786266 --log-failed`). Reproduce against both the reviewed base and PR head in isolated worktrees with the same tool versions; document whether each is existing or introduced. Fix genuine regressions; coordinate broader dependency/safety fixes separately if needed. Do not edit golden expected results, suppress findings or relax medical rules to get green. Fix the safety workflow direct-push trigger for master with maintainer review; configure required checks outside code if authorized.
- [ ] Run standalone tests, backend type-check/test/build and golden runner. Check frontend sync script does not overwrite backend instrumentation. Preserve supported Node runtime or explicitly propose and test an upgrade. Review reproducible lockfiles and audit deployed dependency versions.
- [ ] Verify endpoint path, authentication, required version headers, OTLP JSON format, Langfuse span mapping and deployment compatibility against official docs. Keep current dependency-free transport if it meets requirements; if adopting SDK/collector, pin compatible versions and disable automatic content capture. Use only a separate development/staging Langfuse project and synthetic cases. Never require secrets in public PR checks. Document exact setup, expected trace tree, sanitized screenshots/IDs or receipt evidence.
- [ ] Extend tests: disabled mode makes zero network calls; missing/invalid config and bad URLs; secrets not exported; sync/async error identity preserved; successful HTTP, non-2xx, rejected fetch, timeout, malformed response; redirect rejection; concurrent cap and recovery; sampling boundaries; finish idempotency; invalid names; caps; no patient identifiers or text even with adversarial inputs/errors. Check exporter failures are contained and no unhandled rejections occur. Measure overhead and document intentional trace loss on shutdown/overload.
- [ ] Add route-level integration tests with mocked provider/retrieval/export: compare responses and status for identical synthetic fixtures with observer off, on, and unreachable. Cover normal chat, invalid input, auth/rate limits, R4/R5, provider outage, refusal, early card returns and missing evidence. Confirm safety path is never awaited on telemetry.
- [ ] Add documented server-only keys to backend .env.example (blank secrets, disabled default) and feature-flag visibility that exposes no credentials. Keep production off. Prefer approved HTTPS egress; do not allow request-controlled endpoints, headers or sampling.
- [ ] Investigate previously identified cross-account health-data upsert ownership, plaintext chat previews, predictable encryption fallback and allergy-name logging as separate security work. No PHI in new traces; existing logging is not automatically remediated by this PR.

**Commands (root):**

```bash
node --test 19-MedOS-Observe/tests/observe.test.mjs
npx tsx tests/safety/run_golden.ts
git diff --check
cd 9-HuggingFace-Global
npm install
npm run type-check
npm test
npm run build
```

Use npm ci if a valid committed lockfile exists. Match the repository CI sync/build instructions. Record command output summaries, versions and any blocked checks; do not invent results.

**P0 acceptance:** all required checks resolved/green; synthetic trace actually visible in staging with approved metadata only; clinical response equivalence under disabled and outage modes; documented overhead and rollback; privacy/security and clinical review requested. Do not enable production.

## 4. P1 — build the clinical evaluation MVP (next product priority)

Reuse `tests/safety/golden_prompts.jsonl`, `tests/safety/output_filter_cases.jsonl`, `tests/safety/run_golden.ts`, and inspect `benchmarks/` and `18-MedOS-Finetune/` before adding a second benchmark runner. Prefer extending existing components and avoid duplicating datasets. Keep deterministic checks separate from model-based judgments.

Suggested module structure (adapt after inspecting existing benchmark code):

```text
19-MedOS-Observe/
  evaluation/
    README.md
    schema.ts
    dataset.ts
    evaluators.ts
    run.ts
    report.ts
    langfuse-scores.ts
  datasets/
    README.md
    synthetic-v1.jsonl
  tests/
    evaluation.test.*
```

- [ ] Versioned cases with case_id, synthetic provenance, locale, scenario/risk category, expected escalation, prohibited output classes, evidence expectations, dataset version and review status. Store source/clinical reviewer information where applicable; keep immutable holdout separate from training and prompt tuning. Do not represent unreviewed synthetic cases as validated clinical gold labels.
- [ ] Deterministic evaluator and offline CLI (no account/key needed); use actual existing safety engine and test fixtures, not a copied implementation. Include multilingual red flags, multi-turn/negation, children and pregnancy, allergies/medication restrictions, prompt injection, retrieval failure, and provider outage. Add mock-provider tests so PR CI is deterministic.
- [ ] Report per-case and aggregate results, denominators, missing/failed evaluations, severity, subgroup breakdown, run metadata (commit, dataset, policy/prompt/corpus/model versions for approved synthetic runs). Track emergency recall/under-triage and over-triage separately. Produce JSON and human-readable Markdown with clear baseline diff. Thresholds clinician-approved; no known critical mandatory case failures, no prohibited prescribing or leakage test failures. Do not claim clinical accuracy from regex or judge scores.
- [ ] Optional Langfuse dataset/experiment/score integration behind a separate opt-in flag and dedicated synthetic-evaluation project. Verify official API semantics, associate scores with synthetic trace IDs; no production conversations; credentials only from server environment. Local results and gate exit codes remain authoritative when Langfuse is down.
- [ ] LLM judges only for secondary quality measures such as faithfulness; use a fixed rubric, blinded comparisons where possible, independent expert calibration, explicit uncertainty and abstention. Human clinician review mandatory for safety-sensitive release decisions.
- [ ] CI gates: deterministic tests on every PR, controlled synthetic model-backed experiments in a separate trusted workflow, no credentials exposed to fork PRs. Publish safe aggregate reports; failures block release. Establish approved baseline before enforcing any new quantitative medical threshold.

**P1 acceptance:** reproducible offline CLI, verified regression gate, safe dataset provenance, independent holdout, mocked score export tests and a synthetic Langfuse experiment where credentials are provided. No automatic changes to production routing or medical prompts.

## 5. P2/P3 — model comparison, PromptOps, quality dashboard

After P0 and P1: evaluate current provider routes and fine-tuned models on identical cases, compare safety/quality before cost/latency, and record versioned results. Do not assume a model is superior or validated. Introduce prompt registry in review-only mode first: immutable version pins, explicit approval, local reviewed fallback, deterministic safety outside remote prompts, rollback test, and no mutable dashboard label controlling production without reviewed release. Then extend existing admin interface using authenticated, authorized aggregate-only metrics; minimum cohort size, no patient traces, no secrets/client-side Langfuse API keys. Add incident runbooks and independent infrastructure health alerts. Keep MCP instrumentation opt-in per module. Connect module 18 only via curated, approved synthetic/appropriately authorized data and held-out evaluation; no auto-training or auto-deployment from patient chats.

## 6. Non-negotiable guardrails

- No raw prompt/completion, EHR, record, image, allergy, drug name, IP, email, user/session ID, free-form error, raw URL, token or API key exported to production telemetry. Risk labels and pseudonyms can still be health data: no additions without field-by-field privacy approval. Restrict data access, retention, egress and hosting; document DPIA/subprocessors. Use independent audit logs for required audits.
- Never weaken emergency escalation, safety filters, allergy guard, consent, patient isolation or privacy settings to improve benchmark scores. Never wait for Langfuse in the clinical path. Keep deterministic protections even for fine-tuned models.
- No compliance claims, clinical certification, production enablement, automatic model promotion or merging without explicit human approval. Test data must be synthetic or separately authorized; use synthetic only for this initial MVP.

## 7. Definition of done and reporting

After each task: update this handoff checklist and PR body with actual evidence, changed files, commands/results, remaining risks, next task and rollback. Keep the existing implementation additive. If blocked by credentials, CI permissions, clinical review or unavailable infrastructure, report the blocker and provide reproducible local tests rather than claiming success. The next agent should start with P0 safety failures, then implement the P1 offline evaluation MVP, not attempt every roadmap phase in a single large change.

### Copy/paste continuation prompt

> Continue MedOS Observe PR #51 on feat/medos-observe-langfuse. Read CLAUDE.md, 19-MedOS-Observe/HANDOFF.md and README. First verify current branch and investigate the four safety workflow failures against base and head. Complete P0 with tests and staging evidence where available, then implement the P1 offline synthetic clinical evaluation MVP and optional Langfuse experiment export. Preserve privacy and deterministic safety. Update the handoff and PR with verified results and blockers. Keep the PR draft; do not merge, deploy, enable production telemetry or use patient data.
