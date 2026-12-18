-- #100 decision 7: dashboard views over analytics_events (spec §12, D74/D187). Weeks are ISO weeks in UTC; every
-- figure is «among players who agreed» (texts-v1 §10). Views only: safe with the release still running.
CREATE VIEW "v_d1_d7" AS
WITH days AS (
	SELECT DISTINCT user_pid, (ts AT TIME ZONE 'UTC')::date AS day
	FROM analytics_events WHERE name = 'app_open' AND user_pid IS NOT NULL
), firsts AS (
	SELECT user_pid, min(day) AS first_day FROM days GROUP BY user_pid
), marked AS (
	SELECT f.first_day,
		f.first_day + 1 < (now() AT TIME ZONE 'UTC')::date AS d1_due,
		f.first_day + 7 < (now() AT TIME ZONE 'UTC')::date AS d7_due,
		EXISTS (SELECT 1 FROM days d WHERE d.user_pid = f.user_pid AND d.day = f.first_day + 1) AS d1,
		EXISTS (SELECT 1 FROM days d WHERE d.user_pid = f.user_pid AND d.day = f.first_day + 7) AS d7
	FROM firsts f
)
SELECT date_trunc('week', first_day)::date AS week,
	count(*)::int AS cohort,
	count(*) FILTER (WHERE d1_due)::int AS cohort_d1,
	count(*) FILTER (WHERE d1_due AND d1)::int AS d1,
	count(*) FILTER (WHERE d7_due)::int AS cohort_d7,
	count(*) FILTER (WHERE d7_due AND d7)::int AS d7
FROM marked GROUP BY 1;
--> statement-breakpoint
CREATE VIEW "v_first_match_finished" AS
WITH s AS (
	SELECT user_pid, props->>'match_id' AS match_id,
		date_trunc('week', min(ts) AT TIME ZONE 'UTC')::date AS week
	FROM analytics_events
	WHERE name = 'game_start' AND (props->>'is_first_match')::boolean AND user_pid IS NOT NULL
	GROUP BY 1, 2
), e AS (
	SELECT DISTINCT user_pid, props->>'match_id' AS match_id
	FROM analytics_events WHERE name = 'game_end' AND (props->>'is_first_match')::boolean
)
SELECT s.week, count(*)::int AS started, count(e.user_pid)::int AS finished
FROM s LEFT JOIN e ON e.user_pid = s.user_pid AND e.match_id = s.match_id
GROUP BY s.week;
--> statement-breakpoint
-- Finished matches (texts-v1 §10: from game_end), humans from the match's game_start.
CREATE VIEW "v_humans_ge2" AS
WITH h AS (
	SELECT props->>'match_id' AS match_id, max((props->>'humans')::int) AS humans
	FROM analytics_events WHERE name = 'game_start' GROUP BY 1
), e AS (
	SELECT props->>'match_id' AS match_id, min(ts) AS ts FROM analytics_events WHERE name = 'game_end' GROUP BY 1
)
SELECT date_trunc('week', e.ts AT TIME ZONE 'UTC')::date AS week,
	count(*)::int AS matches,
	count(*) FILTER (WHERE h.humans >= 2)::int AS with_humans
FROM e LEFT JOIN h ON h.match_id = e.match_id GROUP BY 1;
--> statement-breakpoint
CREATE VIEW "v_rematch" AS
WITH h AS (
	SELECT props->>'match_id' AS match_id FROM analytics_events WHERE name = 'game_start'
	GROUP BY 1 HAVING max((props->>'humans')::int) >= 2
), e AS (
	SELECT props->>'match_id' AS match_id, min(ts) AS ts FROM analytics_events WHERE name = 'game_end' GROUP BY 1
), r AS (
	SELECT DISTINCT props->>'match_id' AS match_id
	FROM analytics_events WHERE name = 'rematch' AND (props->>'started')::boolean
)
SELECT date_trunc('week', e.ts AT TIME ZONE 'UTC')::date AS week,
	count(*)::int AS matches,
	count(r.match_id)::int AS rematched
FROM e JOIN h ON h.match_id = e.match_id LEFT JOIN r ON r.match_id = e.match_id
GROUP BY 1;
--> statement-breakpoint
CREATE VIEW "v_invite_funnel" AS
SELECT c.props->>'invite_id' AS invite_id,
	c.user_pid AS inviter_pid,
	c.props->>'kind' AS kind,
	date_trunc('week', c.ts AT TIME ZONE 'UTC')::date AS week,
	(SELECT count(*)::int FROM analytics_events o
		WHERE o.name = 'invite_opened' AND o.props->>'invite_id' = c.props->>'invite_id') AS opened,
	(SELECT count(DISTINCT f.user_pid)::int FROM analytics_events f
		WHERE f.name = 'invite_first_roll' AND f.props->>'invite_id' = c.props->>'invite_id') AS first_rolls
FROM analytics_events c WHERE c.name = 'invite_created';
--> statement-breakpoint
CREATE VIEW "v_match_duration" AS
SELECT props->>'match_id' AS match_id,
	date_trunc('week', min(ts) AT TIME ZONE 'UTC')::date AS week,
	max((props->>'real_min')::int) AS real_min,
	max((props->>'clock_min')::int) AS clock_min
FROM analytics_events WHERE name = 'game_end' GROUP BY 1;
