CREATE TABLE "deleted_users" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"merged_into" text
);
--> statement-breakpoint
CREATE INDEX "deleted_users_at" ON "deleted_users" USING btree ("at");
--> statement-breakpoint
-- З830: what must be deleted again when a backup comes back; the VPS copies it outside the database every 5 minutes
-- (deploy/playtest/rollisle-backup). Only an id and a time. Three kinds: players who were deleted; accounts in their
-- undo window (the time is ahead; an undo takes them off); guests merged into an account that was or will be deleted.
-- Safe with the release still running: nothing else reads it.
CREATE VIEW "deletion_list" AS
SELECT d.id, coalesce(a.deletion_at, d.at) AS at
FROM deleted_users d LEFT JOIN users a ON a.id = d.merged_into
WHERE d.merged_into IS NULL OR a.id IS NULL OR a.deletion_at IS NOT NULL
UNION ALL
SELECT id, deletion_at FROM users WHERE deletion_at IS NOT NULL;
