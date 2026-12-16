# Claude Code — repository instructions

For work on MedOS Observe / Langfuse (PR #51), read [19-MedOS-Observe/HANDOFF.md](19-MedOS-Observe/HANDOFF.md) first, then its README. Read the existing SAFETY.md, PRIVACY.md, SECURITY.md, THREAT_MODEL.md and GOVERNANCE.md before changes that touch clinical or patient data paths. These instructions also apply to other coding agents.

- Preserve clinical safety, user consent, tenant isolation and current behavior when observability is disabled. Never move deterministic clinical safety into prompts or learned weights.
- Do not use real patient data, secrets, or production endpoints in tests. No raw content or identifiers in telemetry.
- Use small reviewable commits and local tests; report failed or unrun checks accurately. Do not bypass safety checks, merge the PR, deploy or enable production features without maintainer approval.
- Follow the handoff's prioritized acceptance criteria, update its status with evidence as work progresses, and keep the PR draft until required approvals.
