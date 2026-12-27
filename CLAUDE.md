@AGENTS.md

## Claude Code
- Subagents: Explore (built-in) for codebase search, test-writer before implementation, reviewer before opening a PR.
- Skills: /write-spec for new features, /implement-task <issue-number or docs/specs path>. Use /security-review for auth, payments, user data, room protocol and CI changes.
- MCP: context7 for current docs of Colyseus, PixiJS, Better Auth, Drizzle before using their APIs; playwright to check UI with screenshots; neon is read-only (schema and SELECT only).
- Protected-edit hook: a human can start a session with ALLOW_PROTECTED_EDITS=1 to change committed tests, snapshots or golden replays on purpose. The hook sees only Edit/Write; CI («Protected changes», run by auto-merge) holds such a PR until its description has a `protected-consent:` line for each file (AGENTS.md).
