-- #109 part 1: account deletion with a 7-day undo, weekly-meta time zone (nullable or defaulted: safe with the release still running).
ALTER TABLE "users" ADD COLUMN "deletion_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone" text DEFAULT 'Europe/Kyiv' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone_next" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone_next_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone_changed_at" timestamp with time zone;