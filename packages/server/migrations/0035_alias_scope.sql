-- Scenario audit r4 group 5 H-1 (spec §25 З174, D438): a rematch keeps the alias scope of the match it follows, so a
-- 13–17 player keeps one alias with the same people, also after a restart. Null = the match's own id. Nullable add:
-- safe with the release still running.
ALTER TABLE "matches" ADD COLUMN "alias_scope" uuid;
