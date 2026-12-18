-- #99 «Покликати друга»: additive columns with defaults (safe with the release still running).
ALTER TABLE "match_seats" ADD COLUMN "joined_seq" integer;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "call_friend" boolean DEFAULT false NOT NULL;
