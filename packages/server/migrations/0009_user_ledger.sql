-- #96: ledger of 16 concepts per user (new table, safe with the release still running).
CREATE TABLE "user_ledger" (
	"user_id" text NOT NULL,
	"concept" text NOT NULL,
	"shown" smallint DEFAULT 0 NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	CONSTRAINT "user_ledger_user_id_concept_pk" PRIMARY KEY("user_id","concept"),
	CONSTRAINT "user_ledger_concept" CHECK ("user_ledger"."concept" ~ '^L(0[1-9]|1[0-6])$'),
	CONSTRAINT "user_ledger_shown" CHECK ("user_ledger"."shown" >= 0)
);
--> statement-breakpoint
ALTER TABLE "user_ledger" ADD CONSTRAINT "user_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;