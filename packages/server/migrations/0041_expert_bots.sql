ALTER TABLE "users" DROP CONSTRAINT "users_bot_level";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_bot_level_lock";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_bot_level" CHECK ("users"."bot_level" in ('easy', 'intermediate', 'medium', 'expert'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_bot_level_lock" CHECK ("users"."bot_level_lock" is null or "users"."bot_level_lock" in ('easy', 'intermediate', 'medium', 'expert'));