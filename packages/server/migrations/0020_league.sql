-- #115: league points and finish time on match results, weekly summaries. Additive; the index build and the backfill
-- hold writes to match_results for a moment (small table at MVP). Rows the old release writes after the backfill keep
-- finished_at null; they have no league points either (no device hashes yet).
CREATE TABLE "league_week_summaries" (
	"user_id" text NOT NULL,
	"week_key" text NOT NULL,
	"place" smallint NOT NULL,
	"points" integer NOT NULL,
	"matches" integer NOT NULL,
	"top3" boolean NOT NULL,
	"shown_at" timestamp with time zone,
	CONSTRAINT "league_week_summaries_user_id_week_key_pk" PRIMARY KEY("user_id","week_key")
);
--> statement-breakpoint
ALTER TABLE "match_results" ADD COLUMN "league_points" smallint;--> statement-breakpoint
ALTER TABLE "match_results" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "league_week_summaries" ADD CONSTRAINT "league_week_summaries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_results_user_finished" ON "match_results" USING btree ("user_id","finished_at");--> statement-breakpoint
UPDATE "match_results" r SET "finished_at" = m."finished_at" FROM "matches" m WHERE m."id" = r."match_id" AND r."finished_at" IS NULL;
