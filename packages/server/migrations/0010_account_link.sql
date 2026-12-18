-- #109 part 2: guest merges counter (D165) and the time a guest linked a login (nullable or defaulted: safe with the release still running).
ALTER TABLE "users" ADD COLUMN "guest_merges" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "linked_at" timestamp with time zone;