-- #100: analytics tables and users.analytics_consent_at (new tables, nullable column; safe with the release running).
CREATE TABLE "analytics_counters" (
	"day" date NOT NULL,
	"name" text NOT NULL,
	"platform" text NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "analytics_counters_day_name_platform_pk" PRIMARY KEY("day","name","platform")
);
--> statement-breakpoint
CREATE TABLE "analytics_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"name" text NOT NULL,
	"user_pid" text,
	"session_id" text,
	"platform" text,
	"app_version" text,
	"locale" text,
	"account_week" text,
	"props" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "analytics_consent_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "analytics_events_ts" ON "analytics_events" USING btree ("ts");--> statement-breakpoint
CREATE INDEX "analytics_events_name_ts" ON "analytics_events" USING btree ("name","ts");