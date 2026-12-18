/**
 * #100 decision 7: spec §12 targets against the last 8 weeks and the D187 8-week rule.
 * `DATABASE_URL=… pnpm --filter @rollisle/server metrics`. Read-only.
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import { formatMetrics, readMetrics } from '../src/analytics/metrics.ts';

const h = connect(databaseUrl(), 1);
try {
  console.log(formatMetrics(await readMetrics(h.db, new Date())));
} finally {
  await h.close();
}
