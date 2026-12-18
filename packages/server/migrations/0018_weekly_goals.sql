-- #114: weekly goals (additive; safe with the release still running).
CREATE TABLE "user_weekly_goals" (
	"user_id" text NOT NULL,
	"week_key" text NOT NULL,
	"slot" smallint NOT NULL,
	"goal_id" text NOT NULL,
	"target" integer NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"done_at" timestamp with time zone,
	"replaced_from" text,
	CONSTRAINT "user_weekly_goals_user_id_week_key_slot_pk" PRIMARY KEY("user_id","week_key","slot")
);
--> statement-breakpoint
ALTER TABLE "user_weekly_goals" ADD CONSTRAINT "user_weekly_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;