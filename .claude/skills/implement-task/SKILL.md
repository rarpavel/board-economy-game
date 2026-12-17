---
name: implement-task
description: Implement a GitHub issue or a docs/specs file end-to-end into a draft PR. Use when asked to work on an issue number or a docs/specs file.
disable-model-invocation: true
argument-hint: "<issue-number | docs/specs/file.md>"
---
Task: $ARGUMENTS
1. Fetch the issue (`gh issue view`) or read the spec file. Stop and ask if there are no acceptance criteria.
2. Create branch {issue-number}-{slug} (use a git worktree if other work is in progress).
3. Plan. For non-trivial work save the plan to docs/specs/{id}-{slug}.md and wait for approval.
4. Run the test-writer subagent and commit the failing tests separately.
5. Implement until lint, typecheck and tests pass (including conformance on golden replays for engine work). Do not edit tests committed in step 4.
6. UI changes: run the relevant Playwright test and attach screenshots (playwright MCP) for 360×640 and desktop.
7. Run the reviewer subagent; for auth, payments, user data, room protocol or CI also run /security-review. Fix findings.
8. Open a draft PR with .github/pull_request_template.md: issue link, what changed, how verified (commands + output).
9. At most 2 CI fix rounds; if still red, stop and report.
10. When CI is green: `gh pr ready`, then `gh pr edit --add-label auto-merge` unless the issue is ask-first or the PR touches ask-first areas (see AGENTS.md, Merging). Do not merge yourself.
