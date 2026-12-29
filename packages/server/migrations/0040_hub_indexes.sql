-- З870: the hub read every seat and every entitlement of all players for one player's friends, matches and items.
-- З871: a match snapshot is rewritten on every action, and most of that write was the default compression; lz4 takes
-- about half the CPU for a slightly larger row. New rows only; old ones are read as before.
-- Additive: safe with the release still running (it only gets faster). `snapshots` goes first: the meta step reads it
-- and then writes `match_seats`, so the other order could deadlock with the running release.
ALTER TABLE "snapshots" ALTER COLUMN "state" SET COMPRESSION lz4, ALTER COLUMN "room" SET COMPRESSION lz4;--> statement-breakpoint
CREATE INDEX "match_seats_user" ON "match_seats" USING btree ("user_id") WHERE "match_seats"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "entitlements_user" ON "entitlements" USING btree ("user_id");
