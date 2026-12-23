ALTER TABLE "friendships" DROP CONSTRAINT "friendships_order";--> statement-breakpoint
-- The guest merge wrote pairs in the database's collation order; put those in byte order before the check returns.
-- A swapped row cannot collide: the old check kept its reverse from existing.
UPDATE "friendships" SET "user_lo" = "user_hi", "user_hi" = "user_lo" WHERE "user_lo" collate "C" > "user_hi" collate "C";--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_order" CHECK ("friendships"."user_lo" collate "C" < "friendships"."user_hi" collate "C");
