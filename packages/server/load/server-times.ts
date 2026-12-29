/**
 * How long the server itself took for each HTTP call of the load client (#127; Pasha, 29.12: the 300 ms limit reads
 * this time, the time with the generator's network is shown next to it). Every call carries an id in its query; the
 * load stack's Caddy access log holds the id and the duration Caddy saw, from the request's arrival to the end of the
 * answer, waiting for a free slot included. LOAD_ACCESS_LOG_CMD (deploy/loadtest/run.sh) prints that log.
 */
import { exec } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

/** The query parameter with the call's id. */
export const CALL_ID = 'load';

/** Call id → ms on the server. Lines that are not access log entries of the load client are skipped. */
export function parseAccessLog(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of text.split('\n')) {
    // `docker compose logs` puts the container's name in front.
    const json = line.indexOf('{');
    if (json < 0) continue;
    let entry: { duration?: unknown; request?: { uri?: unknown } };
    try {
      entry = JSON.parse(line.slice(json)) as typeof entry;
    } catch {
      continue;
    }
    if (typeof entry.duration !== 'number' || typeof entry.request?.uri !== 'string') continue;
    const id = new RegExp(`[?&]${CALL_ID}=([0-9a-f]+)`).exec(entry.request.uri)?.[1];
    if (id !== undefined) out.set(id, entry.duration * 1000);
  }
  return out;
}

const ATTEMPTS = 3;

/** The command's output, null when it failed. Its text and stderr name the VPS, so only the code is printed. */
function accessLog(cmd: string): Promise<string | null> {
  return new Promise((resolve) => {
    exec(cmd, { timeout: 120_000, maxBuffer: 256 * 2 ** 20 }, (err, stdout) => {
      if (err !== null)
        console.error(`no access log: ${err.killed ? 'stopped' : `exit code ${err.code}`}`);
      resolve(err === null ? stdout : null);
    });
  });
}

/**
 * The times so far; undefined = no command is set (a local run without Caddy: the generator's time is judged, there
 * is no network in it). A command that fails three times gives an empty map, and the verdict says «not measured».
 */
export async function serverTimes(
  cmd: string | undefined = process.env['LOAD_ACCESS_LOG_CMD'],
  pauseMs = 10_000,
): Promise<Map<string, number> | undefined> {
  if (cmd === undefined || cmd === '') return undefined;
  for (let i = 1; i <= ATTEMPTS; i++) {
    const text = await accessLog(cmd);
    if (text !== null) {
      const times = parseAccessLog(text);
      console.log(`access log: server time of ${times.size} calls`);
      return times;
    }
    if (i < ATTEMPTS) await sleep(pauseMs);
  }
  return new Map();
}

/** Share of answered calls that may miss in the log before the server's time counts as not measured. */
const MISSING_SHARE = 0.01;

/** Answered calls without a server time, when they are too many to judge the rest; null = enough is known. */
export function missingTimes(
  calls: readonly { readonly status: number; readonly serverMs?: number | null }[],
): string | null {
  const answered = calls.filter((c) => c.status !== 0);
  const missing = answered.filter((c) => typeof c.serverMs !== 'number').length;
  return missing > answered.length * MISSING_SHARE
    ? `HTTP on the server not measured for ${missing} of ${answered.length} calls`
    : null;
}
