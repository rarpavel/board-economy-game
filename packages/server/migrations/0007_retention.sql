-- #122: state of the retention runner (lease row `runner`, failures per rule).
CREATE TABLE "retention_state" (
	"name" text PRIMARY KEY NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"last_run_at" timestamp with time zone,
	"lease_until" timestamp with time zone
);
