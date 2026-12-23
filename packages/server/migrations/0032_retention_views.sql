-- Retention audit r1 H5 (23.12): the first match and the returns from the game's own tables, like v_signups_daily and
-- v_matches_daily (0027): every player as service figures, counts only, never a user id, nick or email. The
-- consent-based v_first_match_finished and v_d1_d7 (0020) stay: they miss the first match (consent is asked after it)
-- and players who never agreed. Days in UTC. Views only: safe with the release still running.
-- Day 0 is the day of the player's first started match; guests without any match leave after 7 days (retention), so
-- they are not in these cohorts at all.
CREATE VIEW "v_first_match_daily" AS
WITH firsts AS (
	SELECT DISTINCT ON (s.user_id) s.user_id, m.id AS match_id, m.started_at
	FROM match_seats s JOIN matches m ON m.id = s.match_id
	WHERE s.user_id IS NOT NULL AND m.started_at IS NOT NULL
	ORDER BY s.user_id, m.started_at
)
SELECT (f.started_at AT TIME ZONE 'UTC')::date AS day,
	count(*)::int AS started,
	-- Played to the end: the meta job gave the seat XP (a leave, an early surrender or a bot-played seat get none).
	count(r.user_id) FILTER (WHERE r.xp > 0)::int AS finished
FROM firsts f
LEFT JOIN match_results r ON r.match_id = f.match_id AND r.user_id = f.user_id
GROUP BY 1;
--> statement-breakpoint
CREATE VIEW "v_returns_daily" AS
WITH days AS (
	SELECT DISTINCT s.user_id, (m.started_at AT TIME ZONE 'UTC')::date AS day
	FROM match_seats s JOIN matches m ON m.id = s.match_id
	WHERE s.user_id IS NOT NULL AND m.started_at IS NOT NULL
), firsts AS (
	SELECT user_id, min(day) AS day FROM days GROUP BY 1
), marked AS (
	SELECT f.day,
		f.day + 1 < (now() AT TIME ZONE 'UTC')::date AS d1_due,
		f.day + 7 < (now() AT TIME ZONE 'UTC')::date AS w1_due,
		f.day + 8 < (now() AT TIME ZONE 'UTC')::date AS d7_due,
		EXISTS (SELECT 1 FROM days d WHERE d.user_id = f.user_id AND d.day = f.day + 1) AS d1,
		EXISTS (SELECT 1 FROM days d WHERE d.user_id = f.user_id AND d.day BETWEEN f.day + 1 AND f.day + 7) AS w1,
		-- L5: a weekly group that moved its evening by a day still counts («6–8 days» around day 7).
		EXISTS (SELECT 1 FROM days d WHERE d.user_id = f.user_id AND d.day BETWEEN f.day + 6 AND f.day + 8) AS d7
	FROM firsts f
)
SELECT day,
	count(*)::int AS players,
	count(*) FILTER (WHERE d1_due)::int AS cohort_d1,
	count(*) FILTER (WHERE d1_due AND d1)::int AS d1,
	count(*) FILTER (WHERE w1_due)::int AS cohort_w1,
	count(*) FILTER (WHERE w1_due AND w1)::int AS w1,
	count(*) FILTER (WHERE d7_due)::int AS cohort_d7,
	count(*) FILTER (WHERE d7_due AND d7)::int AS d7
FROM marked GROUP BY 1;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'rollisle_stats') THEN
		GRANT SELECT ON "v_first_match_daily", "v_returns_daily" TO rollisle_stats;
	END IF;
END $$;
