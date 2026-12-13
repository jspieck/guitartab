# SereneTab server (`server/`)

The backend, Big win 47 of `../IMPROVEMENTS_AUDIT.md`: Express + Sequelize in TypeScript, an
npm workspace of the guitartab repository, bundled by esbuild into **one file,
`server/dist/app.js`**, that Plesk Passenger (Node 20) starts without an `npm install` on the
host. It copies the setup of Logivilia, which runs on the same netcup hosting.

What it does (accounts and the song library since Big win 48):

| Endpoint | What |
|---|---|
| `GET /api/health` | `{ status, db, uptime, version, time }`; 200, or 503 when the database doesn't answer within 3 s. For uptime monitors and after each deploy. |
| `POST /api/reports` | An error the app didn't catch: message, stack, source, app version, layout (+ the browser's User-Agent header). No song data, no IP address. 16 KB max, 20 per IP per 10 min, 5000 per day in all; kept 30 days. |
| `POST /api/feedback` | The About dialog's "How is it going?": text, optional contact, optional mood. 5 per IP per hour; kept 365 days. |
| `/api/auth/*` | `GET options` (which sign-in methods work), `GET me`; `POST signup`, `login` (password), `email-link` + `email-link/verify` (magic link; creates the account on first use), `password-reset` + `password-reset/confirm`, `logout`. 20 sign-ins and 5 mails per IP per 15 min, 3 mails per address per 15 min. |
| `/api/account` | `GET` (profile + library usage), `PATCH` (name, set/change password), `GET sessions`, `DELETE sessions/:id`, `POST sessions/revoke-others`, `GET export` (zip: every song as `.gt` + `account.json`), `DELETE` (with the e-mail address as confirmation: everything goes). |
| `/api/songs` | The library, signed in only: `GET /` (`?since=` incl. tombstones, `q`, `folder`), `POST /`, `GET /:id`, `GET /:id/meta`, `PUT /:id` (`baseRevision`; 409 `CONFLICT` with the server's meta when another device saved first), `PATCH /:id` (folder, tags), `DELETE /:id` (tombstone), `GET /:id/revisions`, `GET /:id/revisions/:n`, `POST /:id/revisions/:n/restore`. Uploads are read with the app's own `.gt` reader (`src/utils/gtDocument.ts`), 4 MB each, quota 500 songs / 50 MB, last 20 revisions kept. |
| `/api/shares` | Share links (Big win 49), signed in: `GET ?songId=`, `POST` (songId, bar/loop/speed, `expiresInDays`; 10 per song, 200 per user; 403 `SHARE_BLOCKED` for a taken-down song), `PATCH /:id`, `DELETE /:id` (turn off), `PUT /:id/preview` (PNG/JPEG the app drew, 512 KB, with the revision it shows). |
| `/api/public/shares/:id` | Anyone: `GET` the newest revision + options (404, 410 `SHARE_EXPIRED`/`SHARE_TAKEN_DOWN`), `POST report` (5 per IP per hour). |
| `GET /s/:id`, `/s/:id/preview` | The share page: `index.html` with the song's og/twitter tags, `noindex`, canonical from `PUBLIC_URL`; the preview image (fallback `/og-image.png`). |
| `/api/admin/shares/*` | `GET reports[?all=1]`, `GET :id`, `POST :id/takedown|restore|dismiss`; the page `/admin.html` uses them (OPERATIONS.md). |
| `GET /api/admin/logs`, `/reports`, `/feedback` | Read-only, `Authorization: Bearer <ADMIN_TOKEN>`; 404 without `ADMIN_TOKEN`. See [OPERATIONS.md](OPERATIONS.md). |

Errors are always `{ code }` (`src/types/backendApi.ts`, which the app shares).

**Sessions and safety.** Signing in sets the httpOnly cookie `st_session` (SameSite=Lax,
`Path=/api`, `Secure` in production; the database keeps only its SHA-256), valid `SESSION_DAYS`.
Every request that changes something must carry `X-Requested-With: SereneTab` (CSRF guard; a
cross-site form can't set it). Passwords: scrypt (N=32768). E-mail tokens are single use, hashed,
20 min (sign-in) / 60 min (reset); a new one replaces the older ones. A password reset or change
signs out the other devices.

## Layout

```
server/
  src/app.ts          entry: start, or `node app.js migrate | migrate:status | backup`
  src/createApp.ts    the Express app without listen() (tests use it): helmet, trust proxy, routes, error handler
  src/config.ts       every setting from environment variables
  src/db.ts           Sequelize connection + models (they never create tables)
  src/migrator.ts     umzug; the list of migrations (explicit, so the bundle has them)
  src/migrations/     schema changes, one file each, never edited after they ran on the host
  src/routes/         public.ts (health, reports, feedback), admin.ts, auth.ts, account.ts, songs.ts
  src/auth.ts         passwords, sessions/cookie, requireUser, CSRF guard
  src/library.ts      song/revision views, upload check, quota, revision pruning
  src/mailer.ts       nodemailer (SMTP); without SMTP_HOST in development the mail goes to the log
  src/logger.ts       console → logs/app.log, rotated at 5 MB (Plesk shows no Node output)
  src/retention.ts    deletes old reports/feedback, expired sessions/tokens and old tombstones, on start and twice a day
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
| `PUBLIC_URL` | `http://127.0.0.1:4179` | The site's address for e-mail links; required (https) in production when `SMTP_HOST` is set |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | –, 465, true for 465, –, –, `SMTP_USER` | Without `SMTP_HOST` production offers password sign-in only (no links, no reset); development logs the links |
| `COOKIE_SECURE` | `true` in production | `false` only for a local production-mode start over http |
| `SESSION_DAYS` | 60 | |
| `LIBRARY_MAX_SONGS`, `LIBRARY_MAX_MB`, `LIBRARY_REVISIONS_KEPT`, `LIBRARY_TOMBSTONE_DAYS` | 500, 50, 20, 30 | Per-user quota, revisions kept per song, days a deleted song stays visible to `?since=` |
| `RATE_LIMIT_SCALE` | 1 | Multiplies the sign-in/mail limits (tests use 100) |

## The app's side

`VITE_BACKEND_URL` at build time (`/` = same origin) switches it on: `src/services/backend/`
(`backendUrl.ts`, `errorReports.ts` = a lazy chunk loaded on the first uncaught error,
`feedback.ts`), the form and the "Send error reports" switch in About (`CopyrightModal.vue`,
setting `errorReports`). Without it (dev server, unit tests, e2e) nothing is sent and the form is
hidden. The editor never waits for the server; every request fails silently.

Accounts and the library (Big win 48): `services/backend/accountApi.ts` (every endpoint, never
throws), `services/library/librarySync.ts` (offline-first sync, lazy chunk `library`, started by
`services/backgroundServices.ts` after startup), the Library dialog
(`components/library/LibraryModal.vue`, File → My library) and the light account page
`account.html` (`src/account/`, a second Vite entry).

Deploying: `../DEPLOYMENT.md` (Plesk Node.js, the `deploy` branch layout). Running it:
[OPERATIONS.md](OPERATIONS.md).
