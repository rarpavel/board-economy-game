-- #111 part 3 (decision 5): keyed device hash per seat at the start, for the league's «different devices»; the meta job clears it.
ALTER TABLE "match_seats" ADD COLUMN "device_hash" text;