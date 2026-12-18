-- #115: league points and finish time on match results, weekly summaries (additive; the backfill copies the finish of earlier matches; safe with the release still running).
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
