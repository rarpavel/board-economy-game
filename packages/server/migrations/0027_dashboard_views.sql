-- Plan «Аналітика гравців» (22.12): views for the dashboards at stats.<site> (docs/ops/stats.md). Days in UTC.
-- Views only: safe with the release still running. Counts and sums, never a user id, nick or email.
-- Players and matches come from the game's own tables (every player, as service figures); taps only from
-- analytics_events, so «among players who agreed» as the rest of #100. Averages leave as sums and counts, so a panel
-- over many days weighs every match or seat the same.
-- v_signups_daily counts players still in `users`: guests without matches leave after 7 days (retention), so an
-- older day shows the players who stayed.
CREATE VIEW "v_signups_daily" AS
SELECT (created_at AT TIME ZONE 'UTC')::date AS day,
	count(*)::int AS players,
	count(*) FILTER (WHERE NOT is_anonymous)::int AS accounts
FROM "users" GROUP BY 1;
--> statement-breakpoint
CREATE VIEW "v_matches_daily" AS
WITH s AS (
	SELECT match_id,
		-- A person's seat stays a person's after its account is deleted (user_id becomes null, D90).
		count(*) FILTER (WHERE bot_level IS NULL)::int AS humans,
		count(*) FILTER (WHERE bot_level IS NOT NULL)::int AS bots
	FROM match_seats GROUP BY 1
)
SELECT (m.started_at AT TIME ZONE 'UTC')::date AS day,
	CASE WHEN coalesce(s.humans, 0) >= 2 THEN 'with_friends' ELSE 'solo' END AS kind,
	count(*)::int AS started,
	count(*) FILTER (WHERE m.status = 'finished')::int AS finished,
	coalesce(sum(extract(epoch FROM m.finished_at - m.started_at)::int) FILTER (WHERE m.status = 'finished'), 0)::bigint
		AS finished_seconds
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
	-- The play counters came with PR 578; older events have none and count only in `seats`.
	count(props->>'rounds_played')::int AS counted,
	coalesce(sum((props->>'rounds_played')::int), 0)::int AS rounds,
	coalesce(sum((props->>'properties_bought')::int), 0)::int AS bought,
	coalesce(sum((props->>'levels_built')::int), 0)::int AS built,
	coalesce(sum((props->>'trades_completed')::int), 0)::int AS trades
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
