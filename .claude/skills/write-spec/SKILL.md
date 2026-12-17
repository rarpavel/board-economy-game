---
name: write-spec
description: Turn a feature idea into a spec in docs/specs/ and agent-ready GitHub issues. Use when planning a new feature or an MVP plan step.
disable-model-invocation: true
argument-hint: "[feature idea]"
---
Feature: $ARGUMENTS
1. Read docs/product/spec.md (v9, normative) and the companions it cites for this feature. Ask clarifying questions one at a time, each with 2–4 options and one marked (Recommended).
2. Write docs/specs/{id}-{slug}.md from docs/specs/_template.md: goal, context (spec sections, files, similar code), testable acceptance criteria, must not change, how to verify (exact commands), risks.
   Check the spec against AGENTS.md → Principles. If the feature would change game rules, stop: rules change only via a change list with an estimate in weeks approved by the human (D188).
3. Split into tasks that each fit one small PR. Show the list and ask before creating issues with `gh` using .github/ISSUE_TEMPLATE/agent-task.md and the agent-ready label.
