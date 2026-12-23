# Secrets: where each one lives and how to replace it

For a suspected leak, or a routine change. Every row says what breaks and how to check the new value works. After
any change on the VPS, `sudo rollisle-hostcheck` must print `host check: ok`.

## On the VPS (`/opt/rollisle/env`, root only, made by `install.sh`)

| Secret | Copy elsewhere | Replace | What it changes | Check |
| --- | --- | --- | --- | --- |
| `AUTH_SECRET` (signs session tokens) | encrypted next to each dump in R2 (`.env.age`) | **Mac:** `ROTATE_AUTH_SECRET=1 deploy/playtest/install.sh <admin>@<host> <site> <deploy key .pub>` | Nobody is signed out: the old secret stays as `AUTH_SECRET_PREVIOUS` and its tokens still sign in; new sign-ins use the new one. The derived keys (device hashes, weekly goals, web push) stay, pinned by `KEYS_SECRET`. The server rolls into the other slot like an update. | A guest from before still signs in; the next night's `.env.age` holds both secrets |
| `AUTH_SECRET_PREVIOUS` | as above | a second rotation replaces it with the secret of the first; `install.sh` refuses a second one within 24 hours, so repeating a failed run is safe | Only cookies signed with an older secret need it. Guests are not affected: the client keeps the unsigned token, which the server accepts after any number of rotations. | — |
| `KEYS_SECRET` (seed of the derived keys) | as above | edit the line in `/opt/rollisle/env`, then `sudo touch /var/lib/rollisle/reroll && sudo rollisle-deploy apply` | Device hashes start over (league device check), weekly goals not chosen yet change, every push subscription stops until its player turns push on again | Push to a test device after turning it on again |
| `ANALYTICS_SECRET` (analytics pseudonyms) | as above | do not, unless it leaked: edit the line, reroll as above | Every player gets a new pseudonym: dashboards split into before and after | Grafana shows new events |
| `DB_PASSWORD` | none needed | do not by hand: the data volume keeps the first password. On a leak: `ALTER ROLE rollisle PASSWORD '…'` in the db container, the same value in `env`, reroll | The database is reachable only on the internal network, so a leak alone does not expose it | Server healthy after the reroll |
| `INTERNAL_TOKEN` (drain request) | none needed | delete the line from `env` and run `install.sh` (makes a new one), then reroll | Only the drain of the old slot uses it | The next update drains the old slot |

## In GitHub (Settings → Secrets and variables → Actions)

| Secret | Replace | What it changes | Check |
| --- | --- | --- | --- |
| `PLAYTEST_DEPLOY_KEY` | `ssh-keygen -t ed25519 -N '' -f deploy_key`; the secret = `deploy_key`; run `install.sh … deploy_key.pub` | The old key stops working on the VPS at once | Deploy playtest → Run workflow is green |
| `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY` | new R2 token (Object Read & Write on the backup bucket only), update both secrets, delete the old token in Cloudflare, run Deploy playtest (writes `backup.env`) | The VPS uploads with the new token from the next night | `sudo rollisle-backup` prints `off-site copy`; Backup workflow green |
| `BACKUP_AGE_IDENTITY` (+ `ops/backup-recipient.txt`) | new pair with `age-keygen`; commit the new public key, put the private one in the secret and the password manager. **Keep the old private key**: older dumps in R2 stay readable only with it | Old dumps stay encrypted to the old key until R2 deletes them (35 days, monthly 365); someone with the old key can still read those | Restore test workflow green after the next night |
| `SKIN_SIGNING_KEY` | a new key needs a client release with its public half (`packages/skins/src/public-key.ts`) and a new publish of the packs | Packs signed with the old key stop verifying in the new client | The board draws the skins |
| `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET`, `APPLE_PRIVATE_KEY` | new value in the provider's console, update the secret, run Deploy playtest | Sign-in with that provider uses the new value after the reroll | Sign in with that provider |
| `EMAIL_RESEND_KEY`, `EMAIL_POSTMARK_TOKEN` | new key in the provider, update the secret, Deploy playtest, revoke the old key | Email codes go out with the new key | Request a code to your own address |
| `SENTRY_AUTH_TOKEN`, `SENTRY_READ_TOKEN` | new token in Sentry, update the secret, revoke the old one | Source map upload and the weekly report | The next deploy uploads source maps |

## The sessions in the dumps
Session tokens sit in the database as they are, so whoever has a dump **and** the age private key can sign in as any
player whose session was alive then (up to 180 days). Rotating `AUTH_SECRET` does not stop that. When the age key
leaked or the VPS may have been taken over, also end every session. **VPS:**
```bash
sudo docker exec rollisle-db-1 psql -U rollisle -d rollisle -c 'DELETE FROM sessions'
```
The price: everyone signs in again; guests without an email or social login lose their account for good. Do it only
for those two cases, and write the time in the ops log.

The Sentry DSNs are repository variables: they are public by design (the browser one ships in the bundle).
