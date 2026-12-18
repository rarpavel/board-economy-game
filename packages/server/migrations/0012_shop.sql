-- #119: entitlements, «Хочу цей скін», skin trials, showcase offer time (additive, safe with the release still running).
CREATE TABLE "entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"source" text NOT NULL,
	"platform" text NOT NULL,
	"transaction_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoke_reason" text,
	CONSTRAINT "entitlements_source" CHECK ("entitlements"."source" in ('base', 'level', 'achievement', 'purchase', 'grant')),
	CONSTRAINT "entitlements_platform" CHECK ("entitlements"."platform" in ('server', 'web', 'ios', 'android', 'steam')),
	CONSTRAINT "entitlements_status" CHECK ("entitlements"."status" in ('active', 'revoked')),
	CONSTRAINT "entitlements_revoked" CHECK (("entitlements"."status" = 'revoked') = ("entitlements"."revoked_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "skin_trial_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "skin_trials" (
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"day" text NOT NULL,
	"count" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "skin_trials_user_id_item_id_day_pk" PRIMARY KEY("user_id","item_id","day")
);
--> statement-breakpoint
CREATE TABLE "skin_wants" (
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skin_wants_user_id_item_id_pk" PRIMARY KEY("user_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "showcase_offer_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skin_trial_tokens" ADD CONSTRAINT "skin_trial_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skin_trials" ADD CONSTRAINT "skin_trials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skin_wants" ADD CONSTRAINT "skin_wants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entitlements_active" ON "entitlements" USING btree ("user_id","item_id") WHERE "entitlements"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "entitlements_transaction" ON "entitlements" USING btree ("platform","transaction_id") WHERE "entitlements"."transaction_id" is not null;--> statement-breakpoint
CREATE INDEX "skin_trial_tokens_user" ON "skin_trial_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "skin_wants_item" ON "skin_wants" USING btree ("item_id");