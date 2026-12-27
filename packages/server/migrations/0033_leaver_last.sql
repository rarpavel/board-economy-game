-- D158, scenario audit r2 group 2 M-3 (23.12): the seat left with «Вийти»; the meta step gives it no XP and the last place.
ALTER TABLE "match_seats" ADD COLUMN "left_seq" integer;