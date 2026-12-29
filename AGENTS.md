# Rollisle
Online economic board game (classic property-trading mechanics with original rules, name, brand and skins) for web first, then Steam and mobile. Solo developer; AI agents write most of the code.
Stack (planned, ADR): TypeScript, pnpm monorepo; React (UI) + PixiJS (board); Colyseus (authoritative server); Neon Postgres + Drizzle + Better Auth; Vitest + fast-check; Playwright; Fly.io, Cloudflare Pages + R2.

## Commands
Node 22 (.nvmrc), pnpm 10 (packageManager; `corepack enable`).
- `pnpm install` – install workspace
- `pnpm lint` – ESLint (import direction between packages, engine purity, no Math.random)
- `pnpm typecheck` – tsc per package (strict, noUncheckedIndexedAccess)
- `pnpm test` – Vitest in every package (`pnpm --filter @rollisle/engine test` for one) + lint-rule fixtures in test/lint
- `pnpm --filter @rollisle/engine conformance:full` – engine against the golden replays in `golden/`; `GOLDEN_DIR=DIR` runs a full corpus (how to make one: tools/README.md)
- `pnpm format` / `pnpm format:check` – Prettier
CI (.github/workflows/ci.yml) runs format:check, lint, typecheck, test on every PR that changes code, plus the DB/kill -9, golden and playtest-image jobs when their files change. Five critical browser scenarios and the two-tab restart (.github/workflows/critical.yml) run on every PR that touches the client or the server, and on main before each deploy (a red main is not deployed). The full Playwright e2e runs nightly on main: for client or room changes run `pnpm --filter @rollisle/client e2e` locally, or the full CI on the branch (`gh api -X POST repos/{owner}/{repo}/actions/workflows/ci.yml/dispatches -f ref=<branch>`).

## Layout (planned, MVP plan)
- packages/engine – pure rules: (state, action) → state. Shared by server, client and bots.
- packages/protocol – Zod schemas of room messages and spectator projection.
- packages/bots – bot players (3 levels).
- packages/table – one match at a table without network or Node: match, timers, bots in seats, messages per viewer (З980). Shared by the server's room and the offline match on the device.
- packages/server – Colyseus rooms, match journal, timers, RNG, auth, DB (Drizzle).
- packages/client – React UI + PixiJS board diorama.
- packages/skins – versioned skin packs (JSON manifest + Zod schema + assets).
- tools/reference-engine – Python reference engine (R9-2) used to export golden replays. Read-only reference, not shipped.
- docs/product – normative product spec v9 and companions.
Dependency direction: engine ← protocol ← {bots, server, client}; bots ← table ← server; skins ← {server, client}. One exception: packages/client/src/advice may import @rollisle/bots/advice (З970, loaded on a tap). engine imports nothing from other packages and no I/O, timers or randomness.

## Workflow
- One GitHub issue = one branch ({issue-number}-{slug}) = one small PR (reviewable in 15–30 min).
- Non-trivial work: plan first (plan mode or docs/specs/{id}-{slug}.md), then failing tests (test-writer), then code.
- Do not modify committed tests or golden replays unless the task explicitly requires it. A PR that changes or removes a committed test, reference snapshot or golden replay (.claude/hooks/protected-paths.mjs) auto-merges only with a line per file in its description naming the human's decision: `protected-consent: cmsg_<card or message id> <path> [<path>…]` (check «Protected changes»; if the repo variable PROTECTED_APPROVER is set, that account must also approve the head commit). After editing the description (or the approval) toggle the `auto-merge` label. New files pass. The check catches oversight, not a forged line: never write one without the human's decision. Standing decision for flaky tests (Pasha, 27.12): a change to a committed test that only changes how long or how it waits (a timeout, waiting for a state instead of a fixed pause, a fallback when the state already passed) needs no new card; cite `protected-consent: cmsg_01CSspS5472A9RGT8Dv6onjzVg5Qs9Dvq1P5dedLBfvQAk <path>` and say in the PR what changed. Standing decision for tests that follow an agreed change (Pasha, 28.12): a committed test may be updated without its own card when the update follows directly from a change already agreed (for example a new field in the list of fields); cite `protected-consent: cmsg_01CSspS5472A9RGT8Dv6onjz8NT1vBCxCn46FE5zP2S1iE <path>` and say in the PR what changed. It does not cover game rules, money, security, privacy, reference snapshots, golden replays, or tests that simply fail. Standing decision for falsely failing tests (Pasha, 29.12): a committed test that fails without a fault in the code it checks (its port, timing, environment or own setup) may be fixed without a card when every assertion it makes stays as it is; cite `protected-consent: cmsg_01CSspS5472A9RGT8Dv6onjzFLjBXpXrECdA6QBvvT5bBd <path>` and say in the PR why it failed and what changed. A test that fails because the code is wrong is fixed in the code, never in the test. This decision does not cover game rules, money, security, privacy, reference snapshots or golden replays. Any other change to what a test checks, and those areas, still need their own card.
- If the task cannot be done as specified, stop and explain why. Never fake success (skipped tests, stubs, exit 0).
- Every step of the MVP plan ends in a playable build; keep main playable.
- Merging: when CI is green and the reviewer subagent is done, mark the PR ready and add the `auto-merge` label. `.github/workflows/auto-merge.yml` squash-merges it once every check, including "AI review", is green. This applies to every area, including protocol, DB, dependencies, .github/ and .claude/. Do not merge with `gh pr merge` or `--admin`; let the workflow do it.

## Principles
- MUST: engine has no RNG, clock or timers. Dice, shuffles, turn order, role offers and timeouts arrive as system actions from the room and are journaled (spec §16, D12, D108). Replaying the journal reproduces the match without a seed.
- MUST: all game arithmetic is integer (money as integer, percentages in basis points, rounding per spec D1). No floats in engine or protocol.
- MUST: randomness only via crypto.randomInt on the server; Math.random is forbidden (lint rule, χ² test in CI).
- MUST: TS engine matches the Python reference on golden replays (conformance). On a mismatch, read spec v9 first; if the spec is ambiguous, stop and ask, never "fix" the replay.
- MUST: spectator/opponent projection never leaks hidden state (deck order, RNG, auction passes, others' trade offers).
- MUST: money invariant holds: player-to-player transfers preserve the sum; only bank payments change it (D1).
- MUST: every room message has a Zod schema; handlers never throw out (error = rejected action); client action ids are idempotent.

## Gotchas
- docs/spec.md and docs/stages/ are historical copies (v1, 15.12.2026) kept for context. They are superseded by docs/product/spec.md v9; never implement from them.
- Spec v9 is normative (D188): rules change only through a change list with an estimate in weeks, approved by the human. Sections 1–16 are current; 19–24 are the decision log.
- "Object" in the spec = group cell; "property" = object or infrastructure. Purchase, auction, mortgage, trade apply to any property (spec header, D128).
- Bump ENGINE_VERSION (packages/engine/src/version.ts) in any PR that changes rule behaviour; matches store it for dispute replays (#62). CI job `engine-version` fails a PR that changes engine rules/reduce/config/money or golden/ without it, unless the PR body has a line `engine-version: unchanged <reason>`.
- A spec §25 entry not yet on main, whatever its number, goes in its own file in docs/product/changes/ (see its README), never appended to spec.md: parallel PRs appending there conflicted and auto-merge skipped them. Open green PRs without a conflict stay as they are.
- Rules details live in companions, not in spec text: edge-cases.md, event-deck.md, engine-draft.md (✎ v9 marks).
- Motion timings: prototype v3.1 is the reference; engine-side requirements in docs/product/motion-engine-requirements.md.
- Copy in UI comes from docs/product/texts-v1.md and docs/product/texts/*.md (UK + EN); do not invent player-facing text. New copy goes in its own file in docs/product/texts/ (see its README), never appended to texts-v1.md; a change to a text already in texts-v1.md stays there. Checks read them all through scripts/texts-doc.mjs.

## Boundaries
- Always: lint + typecheck before every commit; all tests green before opening a PR (except the red-tests commit in TDD).
- Extra care (no human approval needed; explain the reason in the PR description): adding or upgrading dependencies; DB schema and migrations; edits to .github/ and .claude/; changes to packages/protocol or to engine rules behaviour. Escalate to the human only for money, accounts, secrets, legal, or a spec v9 rule change (D188).
- Never: commit secrets or read .env files; force push; edit applied migrations, committed tests or golden replays; disable or skip tests; use Math.random; write to the Neon DB through MCP (it is read-only by design).

## Docs
Product spec: docs/product/spec.md (v9) · Rules companions: docs/product/edge-cases.md, event-deck.md, engine-draft.md · Content: docs/product/meta-game.md, neutral-skin.md, space-skin.md, steam-skin.md, ux-spec-v2.md, texts-v1.md · Architecture: docs/architecture.md · Feature specs: docs/specs/ · Review rules: REVIEW.md

<!-- project-init -->
