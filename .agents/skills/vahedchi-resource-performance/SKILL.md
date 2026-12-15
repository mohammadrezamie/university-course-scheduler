---
name: vahedchi-resource-performance
description: Profile service resource budgets, response latency and database contention without harming the shared host.
---

# vahedchi-resource-performance

Read AGENTS.md, current decisions, relevant requirements, exact code and tests. This is original Vahedchi adaptation of owner-authorized Tekin guidance, not a transfer of operational authority or PHP-specific runtime instructions.

Baseline same machine/fixture, warm and cold, p50/p95/p99, CPU, peak RSS, request size, query count, durable writes, error and queue/solver limits. Profile Rust release binaries and Node/Go equivalents against the same workload. Prefer bounded queries, indexes, prepared statements, pagination and one authoritative writer; no speculative daemon. Separate UI timing and GPU frame costs; stop offscreen motion. Build/load-test off-host, never consume Tekin capacity or its private CI. Record proposed versus measured limits, other-service health gate, before/after, cost and rollback; stop if capacity or permissions unverified.

## Provenance
- [tna-performance-and-vps](https://github.com/mohammadrezamie/tnacompany/blob/19f015a5cf11cb53e093cb896acf205bd5710d8d/.agents/skills/tna-performance-and-vps/SKILL.md)
- [tna-motion-gpu-performance-qa](https://github.com/mohammadrezamie/tnacompany/blob/19f015a5cf11cb53e093cb896acf205bd5710d8d/.agents/skills/tna-motion-gpu-performance-qa/SKILL.md)

No remote installer, private configuration, credentials or new paid dependency. Follow repository-specific gates and document unresolved limitations.
