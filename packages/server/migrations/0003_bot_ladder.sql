ALTER TABLE "matches" ADD COLUMN "bots_version" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bot_level" text DEFAULT 'easy' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bot_level_lock" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bot_loss_streak" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_bot_level" CHECK ("users"."bot_level" in ('easy', 'intermediate', 'medium'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_bot_level_lock" CHECK ("users"."bot_level_lock" is null or "users"."bot_level_lock" in ('easy', 'intermediate', 'medium'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_bot_loss_streak" CHECK ("users"."bot_loss_streak" >= 0);