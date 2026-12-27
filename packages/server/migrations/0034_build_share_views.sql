-- Code audit r3 rules M2 (spec §25 З194, D454): in a model where people never sell to each other, 71–81 % of matches
-- end with no building at all. Whether living people play like that only a playtest shows, so the share of finished
-- matches with no level built, and the trades, per kind of table. Service figures from the game's own tables, like
-- v_matches_daily (0027): counts only, never a user id. Days in UTC (the finish). Views only: safe with the release
-- still running.
CREATE VIEW "v_build_share_daily" AS
WITH s AS (
	SELECT match_id,
		-- A person's seat stays a person's after its account is deleted (user_id becomes null, D90).
		count(*) FILTER (WHERE bot_level IS NULL)::int AS humans,
		count(*) FILTER (WHERE bot_level IS NOT NULL)::int AS bots
	FROM match_seats GROUP BY 1
), r AS (
	SELECT match_id,
		sum((facts->>'levelsBuilt')::int)::int AS levels,
		-- Each trade counts on both of its seats.
		sum((facts->>'tradesCompleted')::int)::int AS seat_trades
	FROM match_results GROUP BY 1
)
SELECT (m.finished_at AT TIME ZONE 'UTC')::date AS day,
	CASE
		-- A friend who took a bot seat («Покликати друга») came after bots had played: not a table of people only.
		WHEN coalesce(s.humans, 0) >= 2 AND coalesce(s.bots, 0) = 0 AND NOT m.call_friend THEN 'people_only'
		-- Unlike v_matches_daily's with_friends (2+ people, bots or not): people only are counted apart here.
		WHEN coalesce(s.humans, 0) >= 2 THEN 'people_with_bots'
		ELSE 'solo'
	END AS kind,
	count(*)::int AS finished,
	count(*) FILTER (WHERE r.levels = 0)::int AS no_building,
	coalesce(sum(r.seat_trades), 0)::int AS seat_trades
FROM matches m
-- A finished match counts once its meta job wrote the results.
JOIN r ON r.match_id = m.id
LEFT JOIN s ON s.match_id = m.id
WHERE m.status = 'finished' AND m.finished_at IS NOT NULL
GROUP BY 1, 2;
--> statement-breakpoint
-- The dashboards' read-only role (deploy/stats/install.sh); absent in tests and before the first install.
DO $$
BEGIN
	IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'rollisle_stats') THEN
		GRANT SELECT ON "v_build_share_daily" TO rollisle_stats;
	END IF;
END $$;
