# SereneTab server (`server/`)

The backend, Big win 47 of `../IMPROVEMENTS_AUDIT.md`: Express + Sequelize in TypeScript, an
npm workspace of the guitartab repository, bundled by esbuild into **one file,
`server/dist/app.js`**, that Plesk Passenger (Node 20) starts without an `npm install` on the
host. It copies the setup of Logivilia, which runs on the same netcup hosting.

What it does today (no accounts yet; those are Big win 48):

| Endpoint | What |
|---|---|
| `GET /api/health` | `{ status, db, uptime, version, time }`; 200, or 503 when the database doesn't answer within 3 s. For uptime monitors and after each deploy. |
| `POST /api/reports` | An error the app didn't catch: message, stack, source, app version, layout (+ the browser's User-Agent header). No song data, no IP address. 16 KB max, 20 per IP per 10 min, 5000 per day in all; kept 30 days. |
| `POST /api/feedback` | The About dialog's "How is it going?": text, optional contact, optional mood. 5 per IP per hour; kept 365 days. |
| `GET /api/admin/logs`, `/reports`, `/feedback` | Read-only, `Authorization: Bearer <ADMIN_TOKEN>`; 404 without `ADMIN_TOKEN`. See [OPERATIONS.md](OPERATIONS.md). |

Errors are always `{ code }` (`src/types/backendApi.ts`, which the app shares).

## Layout

```
server/
  src/app.ts          entry: start, or `node app.js migrate | migrate:status | backup`
  src/createApp.ts    the Express app without listen() (tests use it): helmet, trust proxy, routes, error handler
  src/config.ts       every setting from environment variables
  src/db.ts           Sequelize connection + models (they never create tables)
  src/migrator.ts     umzug; the list of migrations (explicit, so the bundle has them)
  src/migrations/     schema changes, one file each, never edited after they ran on the host
  src/routes/         public.ts (health, reports, feedback), admin.ts
  src/logger.ts       console → logs/app.log, rotated at 5 MB (Plesk shows no Node output)
  src/retention.ts    deletes old reports/feedback on start and twice a day
  src/backup.ts       mysqldump → backups/
  scripts/build.mjs   esbuild bundle → dist/app.js (version = package.json + commit)
  scripts/smoke.mjs   starts the bundle on a temp SQLite file, checks /api/health and one report
  test/               Vitest + supertest, in-memory SQLite
```

The server may import `src/types` and `src/utils` from the app, nothing else (ESLint and
`tests/layering.test.ts` check it).

## Commands (from the repository root)

```bash
npm run test:server        # API tests (SQLite in memory)
npm run typecheck:server
npm run build:server       # server/dist/app.js
npm run smoke:server       # start the bundle once and check it
npm run dev -w server      # build + start on :3000; without DB_USER it uses SQLite in server/local.sqlite
npm run dev:backend        # the app's dev server on :4179 with VITE_BACKEND_URL=/ (proxies /api to :3000)
TEST_DB_DIALECT=mysql DB_USER=… DB_PASSWORD=… DB_NAME=… npm run test:server   # the tests against MySQL (drops all tables!)
```

`npm run verify` and CI (`.github/workflows/ci.yml`, jobs "Server (SQLite)" and "Server (MySQL)")
run the typecheck, the tests, the bundle and its start on Node 20; lint covers `server/` too.

A full local stack like the host: `npx vite build --mode backend` (the app with the backend
switched on), then start the bundle with `NODE_ENV=production DB_DIALECT=sqlite DB_STORAGE=x.sqlite
STATIC_DIR=dist node server/dist/app.js` and open http://127.0.0.1:3000.

## Configuration

Environment variables only. On the host: Plesk → Node.js → "Umgebungsvariablen" (there is no
`.env` there). Locally: `server/.env` (git-ignored; copy `.env.example`).

| Variable | Default | |
|---|---|---|
| `NODE_ENV` | `development` | `production` on the host |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | `localhost`, `3306`, `serenetab`, –, – | MySQL; `DB_USER` is required in production |
| `DB_DIALECT` | `mysql` (SQLite in tests, and in development without `DB_USER`) | `sqlite` + `DB_STORAGE` (file) for local starts only; the host has no sqlite3 |
| `DB_MIGRATE_ON_START` | `true` | `false`: refuse to start while migrations are pending; apply them with `node app.js migrate` |
| `ADMIN_TOKEN` | – | ≥ 32 random characters; turns on `/api/admin/*` |
| `LOG_FILE`, `LOG_MAX_BYTES` | `logs/app.log`, 5 MB | `off` to log to the console only |
| `STATIC_DIR` | `dist` in production, none otherwise | Serves the built app for non-`/api` paths (`off` to disable). On Plesk the web server serves `dist/` itself; this is the fallback. |
| `REPORT_RETENTION_DAYS`, `FEEDBACK_RETENTION_DAYS`, `REPORTS_PER_DAY_MAX` | 30, 365, 5000 | |
| `TRUST_PROXY` | 1 | proxies in front (Plesk's nginx) |
| `PORT` | 3000 | Passenger sets its own |

## The app's side

`VITE_BACKEND_URL` at build time (`/` = same origin) switches it on: `src/services/backend/`
(`backendUrl.ts`, `errorReports.ts` = a lazy chunk loaded on the first uncaught error,
`feedback.ts`), the form and the "Send error reports" switch in About (`CopyrightModal.vue`,
setting `errorReports`). Without it (dev server, unit tests, e2e) nothing is sent and the form is
hidden. The editor never waits for the server; every request fails silently.

Deploying: `../DEPLOYMENT.md` (Plesk Node.js, the `deploy` branch layout). Running it:
[OPERATIONS.md](OPERATIONS.md).
