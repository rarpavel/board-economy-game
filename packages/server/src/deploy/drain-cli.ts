/**
 * `node packages/server/src/deploy/drain-cli.ts` inside a game machine (run by scripts/deploy-server.sh through
 * `fly ssh console`): asks the local server to drain (#72 decision 2, step 3). Exits 0 when the server took it.
 */
const port = process.env['PORT'] ?? '2567';
const token = process.env['INTERNAL_TOKEN'] ?? '';
if (token === '') {
  console.error('INTERNAL_TOKEN is not set');
  process.exit(2);
}
const res = await fetch(`http://127.0.0.1:${port}/internal/drain`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}` },
});
console.log(`drain: ${res.status} ${await res.text()}`);
process.exit(res.status === 202 ? 0 : 1);
