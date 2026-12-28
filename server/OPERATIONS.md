# SereneTab server – operations

How to see what the live server does, read error reports and feedback, and back up and restore
the database. Setup and deploys: `../../DEPLOYMENT.md` (outside the repo). Adapted from
Logivilia's `docs/OPERATIONS.md`, which runs the same way on the same hosting.

## 1. Health check

`GET https://<domain>/api/health` is public and returns, for example:

```json
{ "status": "ok", "db": "ok", "uptime": 5321, "version": "0.0.0+d314e4b", "time": "2026-12-06T12:00:00.000Z" }
```

- **200** when the database answers within 3 seconds, **503** with `"db": "error"` otherwise.
- `version` is the deployed commit, the same as the app's `version.json`. After a deploy it should
  change within a minute (the deploy's `tmp/restart.txt` restarts the app on the next request).
  If it doesn't: Plesk → Node.js → **App neu starten**. A small `uptime` shows the restart happened.
- **The live smoke test** (`.github/workflows/live-smoke.yml`, after every deploy and daily) checks
  it once the repository variable `BACKEND_URL` / `STAGING_BACKEND_URL` is set, including that
  the server runs the deployed version.
- **Uptime monitor (recommended, free):** UptimeRobot, Better Stack or similar: an HTTP(S) keyword
  monitor on the URL with keyword `"status":"ok"`, every 5 minutes, alerting your e-mail. You
  hear about an outage before users do.

## 2. Server log

Plesk's "Protokolle" shows only the web server's access log, not Node's console, so the server
writes its own file (`server/src/logger.ts`):

- **What:** everything the server prints (start, migrations, retention runs, new feedback), every
  request that ended in a 5xx, uncaught exceptions and unhandled rejections with stack traces.
- **Where:** `logs/app.log` in the app root (`httpdocs/logs/app.log`), outside the document root
  `dist/`, so it can't be downloaded, and not in the deploy branch, so a pull leaves it alone. At
  5 MB it becomes `app.log.1` (the older one is replaced): never more than about 10 MB.
- **Read it in the browser** (needs `ADMIN_TOKEN`, see 3): in the browser console on the site:

  ```js
  fetch('/api/admin/logs?lines=300', { headers: { Authorization: 'Bearer <ADMIN_TOKEN>' } }).then(r => r.text()).then(console.log)
  ```

- **Read it in Plesk:** Dateien → `httpdocs/logs/app.log`.
- **If the app doesn't start at all**, the reason is the last lines of this file (Passenger only
  shows a generic error page). Typical: a wrong `DB_*` variable, `DB_USER is not set`, pending
  migrations with `DB_MIGRATE_ON_START=false`.

## 3. Error reports and feedback

Set `ADMIN_TOKEN` (Plesk → Node.js → Umgebungsvariablen; 32+ random characters, e.g. from a
password manager; then "App neu starten"). Then, in the browser console on the site:

```js
const auth = { headers: { Authorization: 'Bearer <ADMIN_TOKEN>' } }
fetch('/api/admin/reports?days=7', auth).then(r => r.json()).then(console.table)   // grouped, most frequent first
fetch('/api/admin/feedback?days=30', auth).then(r => r.json()).then(console.table)
```

Each report group has a `count`, `lastSeen` and the newest `example` (message, stack, version,
layout, browser). Stacks name hashed chunk files; match them to the commit in `appVersion`.
Without the token the same data is in phpMyAdmin (tables `error_reports`, `feedback`).

Retention (as the privacy page says): reports are deleted after 30 days, feedback after 365
days, on start and twice a day. No IP addresses are stored; the rate limiter keeps them in memory
for at most an hour.

### Usage counts

`GET /api/admin/usage?months=12` (or the table in `admin.html`): totals per month and event, from
the table `usage_counts` (day, name, count; nothing about visitors; kept 25 months). It stays
empty until the app is built with the GitHub variable `USAGE_COUNTS=on`. Set that only after the
privacy pages name the counter (text in HANDOVER 3.73).

Visits, pages and features from the web server's log, without any counter: download the access
logs (Plesk → Protokolle) and run `node scripts/usage-report.mjs access_ssl_log access_ssl_log.1.gz`
in the repository. It prints no addresses.

## 4. Database backups

### Routine (netcup Plesk)

1. **Automatic daily backup:** Plesk → Websites & Domains → **Backup-Manager** → **Einstellungen
   für geplante Backups**: activate, *täglich*, content *Websites/Datenbanken* (at least the
   database `serenetab`), keep **14**. If the plan allows, add a *Remote-Speicher* (FTP or cloud).
2. **Monthly off-site copy:** download the newest backup, or Datenbanken → `serenetab` →
   **Exportieren**, and keep it outside netcup.
3. **Before risky changes** (a migration that drops or rewrites data): a manual backup first
   (Backup-Manager → *Sichern*).
4. **Twice a year: test a restore** into a local database (below). A backup that was never
   restored is a guess.

Today the database holds only reports and feedback, so losing it costs little; this matters
from Big win 48 (accounts and songs) on. Set it up now so it is proven by then.

### Anywhere with mysqldump

```bash
node server/dist/app.js backup      # or on the host: node app.js backup (needs the DB_* variables)
```

writes `backups/serenetab-<date>-<time>.sql.gz` (git-ignored) and keeps the newest 14
(`BACKUP_KEEP`, `BACKUP_DIR`). Needs `mysqldump` on PATH. Plesk's "Node.js-Befehle ausführen"
does **not** get the Umgebung variables (Logivilia found this out), so use the Backup-Manager there.

### Restore

1. Stop the app (Plesk → Node.js → *Deaktivieren*), so nothing writes during the restore.
2. Backup-Manager → backup → *Wiederherstellen* → only the database; or Datenbanken →
   `serenetab` → **Importieren** the dump; locally:

   ```bash
   gunzip -c backups/serenetab-<date>-<time>.sql.gz | mysql -h localhost -u serenetab -p serenetab
   ```

3. Start the app again (*Aktivieren*). Pending migrations run on start, so an older dump is
   brought up to the current schema.
4. Check `/api/health`.

## 5. Migrations

Schema changes are files in `server/src/migrations/`, listed in `server/src/migrator.ts`, applied
on start (`DB_MIGRATE_ON_START`, default on). `node app.js migrate:status` lists applied and
pending ones (needs the DB_* variables in its environment). Never edit a migration that ran on
the host; add a new one.
