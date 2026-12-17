CREATE TYPE "public"."match_status" AS ENUM('waiting', 'playing', 'paused', 'finished', 'abandoned');--> statement-breakpoint
CREATE TABLE "journal" (
	"match_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"actor" smallint,
	"client_action_id" uuid,
	"action" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_match_id_seq_pk" PRIMARY KEY("match_id","seq")
);
--> statement-breakpoint
CREATE TABLE "match_seats" (
	"match_id" uuid NOT NULL,
	"seat" smallint NOT NULL,
	"user_id" text,
	"token_hash" text,
	"bot_level" text,
	"turns_total" integer DEFAULT 0 NOT NULL,
	"turns_substituted" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "match_seats_match_id_seat_pk" PRIMARY KEY("match_id","seat")
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text,
	"status" "match_status" NOT NULL,
	"owner_machine" text NOT NULL,
	"lease_until" timestamp with time zone NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	"engine_version" text NOT NULL,
	"server_build" text NOT NULL,
	"protocol_version" integer NOT NULL,
	"seats" smallint NOT NULL,
	"settings" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "snapshots" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"seq" integer NOT NULL,
	"state" jsonb NOT NULL,
	"room" jsonb NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "journal" ADD CONSTRAINT "journal_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_seats" ADD CONSTRAINT "match_seats_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snapshots" ADD CONSTRAINT "snapshots_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "matches_waiting_code" ON "matches" USING btree ("code") WHERE "matches"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "matches_status_owner" ON "matches" USING btree ("status","owner_machine");--> statement-breakpoint
CREATE INDEX "matches_status_lease" ON "matches" USING btree ("status","lease_until");