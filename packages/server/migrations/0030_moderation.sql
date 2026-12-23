CREATE TABLE "moderation_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"target_user" text,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"report_id" uuid,
	"until" timestamp with time zone,
	CONSTRAINT "moderation_log_action" CHECK ("moderation_log"."action" in ('reset-nick', 'lock-nick', 'unlock-nick', 'suspend', 'unsuspend', 'close-report'))
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "nick_locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspended_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "moderation_log" ADD CONSTRAINT "moderation_log_target_user_users_id_fk" FOREIGN KEY ("target_user") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moderation_log_target" ON "moderation_log" USING btree ("target_user","at");