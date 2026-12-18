-- #95: «Перша гра» once per account (nullable column, safe with the release still running).
ALTER TABLE "users" ADD COLUMN "first_game_at" timestamp with time zone;