-- #113: user_achievements, user_achievement_sets (new tables: safe with the release still running).
CREATE TABLE "user_achievement_sets" (
	"user_id" text NOT NULL,
	"ach_id" text NOT NULL,
	"key" text NOT NULL,
	"value" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "user_achievement_sets_user_id_ach_id_key_pk" PRIMARY KEY("user_id","ach_id","key")
);
--> statement-breakpoint
CREATE TABLE "user_achievements" (
	"user_id" text NOT NULL,
	"ach_id" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"unlocked_at" timestamp with time zone,
	CONSTRAINT "user_achievements_user_id_ach_id_pk" PRIMARY KEY("user_id","ach_id")
);
--> statement-breakpoint
ALTER TABLE "user_achievement_sets" ADD CONSTRAINT "user_achievement_sets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_achievements" ADD CONSTRAINT "user_achievements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;