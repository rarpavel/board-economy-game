CREATE TABLE "deleted_users" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"merged_into" text
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deletion_undone_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "deleted_users_at" ON "deleted_users" USING btree ("at");
--> statement-breakpoint
-- З830. Triggers, not code: the previous release may still run in the other slot and must leave the same marks.
CREATE FUNCTION mark_deletion_undone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.deletion_undone_at IS NOT DISTINCT FROM OLD.deletion_undone_at THEN
		NEW.deletion_undone_at := now();
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER users_deletion_undone BEFORE UPDATE OF deletion_at ON users
FOR EACH ROW WHEN (OLD.deletion_at IS NOT NULL AND NEW.deletion_at IS NULL)
EXECUTE FUNCTION mark_deletion_undone();
--> statement-breakpoint
CREATE FUNCTION keep_deleted_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	INSERT INTO deleted_users (id, at) VALUES (OLD.id, now()) ON CONFLICT (id) DO NOTHING;
	RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER users_deleted_account AFTER DELETE ON users
FOR EACH ROW WHEN (OLD.deletion_at IS NOT NULL)
EXECUTE FUNCTION keep_deleted_account();
--> statement-breakpoint
-- What a restored backup must hear about; the VPS copies it outside the database every 5 minutes
-- (deploy/playtest/rollisle-backup). Only an id, a time and what it is: `deleted`; `waiting`, an account in its undo
-- window until that time; `undone`, an account whose player changed their mind (a year is enough, like the backups).
-- A guest merged into an account counts only once the account waits for its deletion or is gone.
CREATE VIEW deletion_list AS
SELECT d.id, coalesce(a.deletion_at, d.at) AS at,
	CASE WHEN a.id IS NULL THEN 'deleted' ELSE 'waiting' END AS what
FROM deleted_users d LEFT JOIN users a ON a.id = d.merged_into
WHERE a.id IS NULL OR a.deletion_at IS NOT NULL
UNION ALL
SELECT id, deletion_at, 'waiting' FROM users WHERE deletion_at IS NOT NULL
UNION ALL
SELECT id, deletion_undone_at, 'undone' FROM users
WHERE deletion_at IS NULL AND deletion_undone_at > now() - interval '368 days';
