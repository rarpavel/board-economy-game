CREATE TABLE "match_results" (
	"match_id" uuid NOT NULL,
	"seat" smallint NOT NULL,
	"user_id" text,
	"place" smallint NOT NULL,
	"xp" integer NOT NULL,
	"xp_breakdown" jsonb NOT NULL,
	"counted_win" boolean NOT NULL,
	"counted_progress" boolean NOT NULL,
	"league_eligible" boolean NOT NULL,
	"facts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_results_match_id_seat_pk" PRIMARY KEY("match_id","seat")
);
--> statement-breakpoint
CREATE TABLE "meta_jobs" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"context" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_progress" (
	"user_id" text PRIMARY KEY NOT NULL,
	"xp_total" integer DEFAULT 0 NOT NULL,
	"level" smallint DEFAULT 1 NOT NULL,
	"stars" integer DEFAULT 0 NOT NULL,
	"track_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_jobs" ADD CONSTRAINT "meta_jobs_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_results_user" ON "match_results" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "meta_jobs_pending" ON "meta_jobs" USING btree ("run_after") WHERE "meta_jobs"."status" = 'pending';