-- Plan «Аналітика гравців» (22.12): views for the dashboards at stats.<site> (docs/ops/stats.md). Days in UTC.
-- Views only: safe with the release still running. Counts and sums, never a user id, nick or email.
-- Players and matches come from the game's own tables (every player, as service figures); taps only from
-- analytics_events, so «among players who agreed» as the rest of #100.
CREATE VIEW "v_signups_daily" AS
SELECT (created_at AT TIME ZONE 'UTC')::date AS day,
	count(*)::int AS players,
	count(*) FILTER (WHERE NOT is_anonymous)::int AS accounts
FROM "users" GROUP BY 1;
--> statement-breakpoint
CREATE VIEW "v_matches_daily" AS
WITH s AS (
	SELECT match_id,
		count(*) FILTER (WHERE user_id IS NOT NULL AND bot_level IS NULL)::int AS humans,
		count(*) FILTER (WHERE bot_level IS NOT NULL)::int AS bots
	FROM match_seats GROUP BY 1
)
SELECT (m.started_at AT TIME ZONE 'UTC')::date AS day,
	CASE WHEN coalesce(s.humans, 0) >= 2 THEN 'with_friends' ELSE 'solo' END AS kind,
	count(*)::int AS started,
	count(*) FILTER (WHERE m.status = 'finished')::int AS finished,
	round(avg(extract(epoch FROM m.finished_at - m.started_at) / 60) FILTER (WHERE m.status = 'finished'))::int
		AS avg_minutes
FROM matches m LEFT JOIN s ON s.match_id = m.id
WHERE m.started_at IS NOT NULL GROUP BY 1, 2;
--> statement-breakpoint
CREATE VIEW "v_ui_taps_daily" AS
SELECT (ts AT TIME ZONE 'UTC')::date AS day, props->>'screen' AS screen, props->>'target' AS target,
	sum((props->>'n')::int)::int AS taps
FROM analytics_events WHERE name = 'ui_tap' GROUP BY 1, 2, 3;
--> statement-breakpoint
CREATE VIEW "v_cell_taps_daily" AS
SELECT (ts AT TIME ZONE 'UTC')::date AS day, (props->>'cell')::int AS cell,
	(props->>'own_turn')::boolean AS own_turn, sum((props->>'n')::int)::int AS taps
FROM analytics_events WHERE name = 'cell_tap' GROUP BY 1, 2, 3;
--> statement-breakpoint
CREATE VIEW "v_screen_views_daily" AS
SELECT (ts AT TIME ZONE 'UTC')::date AS day, props->>'screen' AS screen, count(*)::int AS views
FROM analytics_events WHERE name = 'screen_view' GROUP BY 1, 2;
--> statement-breakpoint
CREATE VIEW "v_game_end_daily" AS
SELECT (ts AT TIME ZONE 'UTC')::date AS day, coalesce(props->>'exit', 'unknown') AS exit,
	count(*)::int AS seats,
	round(avg((props->>'rounds_played')::int), 1) AS avg_rounds,
	round(avg((props->>'properties_bought')::int), 1) AS avg_bought,
	round(avg((props->>'levels_built')::int), 1) AS avg_built,
	round(avg((props->>'trades_completed')::int), 2) AS avg_trades
FROM analytics_events WHERE name = 'game_end' GROUP BY 1, 2;
--> statement-breakpoint
-- The dashboards' read-only role (deploy/stats/install.sh); absent in tests and before the first install.
DO $$
BEGIN
	IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'rollisle_stats') THEN
		GRANT SELECT ON "v_signups_daily", "v_matches_daily", "v_ui_taps_daily", "v_cell_taps_daily",
			"v_screen_views_daily", "v_game_end_daily" TO rollisle_stats;
	END IF;
END $$;
