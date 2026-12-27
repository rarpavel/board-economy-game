-- Code security audit r4 L2 (spec §25 З378, D638): a block keeps the alias scope of the room or match it came from, so
-- a 13–17 player is listed in «Заблоковані» by the name the blocker saw. Nullable add: safe with the release running.
ALTER TABLE "blocks" ADD COLUMN "alias_scope" text;
