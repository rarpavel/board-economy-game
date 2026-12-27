# Review rules (for AI reviewers)
- Reserve Important for: bugs, unmet acceptance criteria, rule mismatches with docs/product/spec.md v9, security, data loss, broken contracts.
- Report at most 5 Nits per PR. Do not report anything CI already enforces (lint, format, types).
- Every claim needs file:line evidence; for rule claims also cite the spec section or decision id (e.g. §4, D257).
- Explicitly flag any change to: tests, golden replays, CI config, lockfiles, migrations, packages/protocol, .claude/.
- Rollisle-specific checks:
  - engine: no Math.random, Date, timers or I/O; integer arithmetic only.
  - server/protocol: hidden state (deck order, RNG, auction passes, others' trade offers) never reaches clients or spectators.
  - every new room message has a Zod schema and is covered by the frame/rate limits.
  - protocol: an existing room message never gains, loses or changes a key at the same PROTOCOL_VERSION (strict schemas: an old tab drops the message whole, an old server rejects it). Add a new message instead, or bump the version. test/wire/v<PROTOCOL_VERSION>.json entries never change; flag any diff to an existing entry there. The snapshot does not see `.refine`/`.superRefine`: a stricter check inside an existing message is the same break.
