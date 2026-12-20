# RIPZAN / THE ZONE — Free Production Deployment Guide

This deploys the **existing** application without rebuilding it:

| Layer | Free service | Repo path |
|---|---|---|
| Frontend (React + Vite) | Cloudflare Pages | `client/` |
| Backend (Express API) | Render Web Service (Free) | `server/` |
| Database | Neon PostgreSQL (Free) | `DATABASE_URL` |
| Audio + avatars | Cloudflare R2 (Free) | `R2_*` |
| Discord bot (optional) | Render Web Service (Free, sleeps) | `discord/` |

Song Wars, judging, rounds, matchups, leaderboard, the community feedback lane, artist accounts, uploads, and the Discord bot are all preserved. No paid domain or paid plan is required.

> **Status:** the code is production-ready and locally verified:
> `npm run build` passes, the full API smoke test passes **75/75**, and a production-mode check confirms CORS + `Secure; SameSite=None` cookies.
> It is **not deployed yet** — deployment happens in your Cloudflare/Render/Neon accounts using the steps below.

---

## 0. What was changed for deployment

- `client/src/api.js` now reads `VITE_API_URL`; all API and media URLs resolve against it.
- `client/src/ui.jsx` sends credentials with same-site audio and resolves avatar URLs correctly.
- `client/public/_redirects` makes Cloudflare Pages serve `index.html` for unknown paths.
- `server/db.js` supports **PostgreSQL via `DATABASE_URL` (Neon)** and keeps SQLite as a local fallback. Existing SQL was converted to async/await so both drivers behave the same.
- `server/schema.js` holds shared SQLite/PostgreSQL schema definitions.
- `server/uploads.js` stores audio/avatars in **Cloudflare R2** when configured, otherwise on local disk for development. Uploads are still magic-byte validated and served through authenticated API routes.
- `server/security.js` supports cross-site cookies (`SameSite=None; Secure`) for Cloudflare Pages → Render.
- `server/index.js` uses `PORT`, has a real database-backed `/api/health`, production CORS, async error handling, and graceful shutdown.
- `render.yaml`, `.env.example` files, migration scripts, and this guide were added.

---

## 1. Create a Cloudflare account

1. Go to <https://dash.cloudflare.com/sign-up> and create a free account.
2. Verify your email.
3. You do **not** need to buy a domain. Cloudflare Pages gives you a free `*.pages.dev` URL.

---

## 2. Connect your GitHub repository

The source folder currently lives at:

`C:\Users\zanju\Downloads\song-wars-platform\song-wars-platform`

If it is not already on GitHub:

1. Install GitHub Desktop (free) or Git for Windows (free).
2. Create a new GitHub repository, for example `ripzan-the-zone`.
3. Push the **whole project folder** (it must contain `client/`, `server/`, `discord/`, `package.json`, `render.yaml`, and `DEPLOYMENT.md`).
4. Do not commit `.env`, `data/`, `uploads/`, or `node_modules/` — `.gitignore` already excludes them.

In Cloudflare: **Workers & Pages → Create → Pages → Connect to Git** and select that repository.

---

## 3. Deploy the frontend on Cloudflare Pages

Build settings:

| Setting | Value |
|---|---|
| Production branch | `main` (or your default branch) |
| Root directory | `client` |
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 20 or newer (22 recommended) |

Environment variable (build-time; required):

| Name | Value |
|---|---|
| `VITE_API_URL` | `https://YOUR-RENDER-SERVICE.onrender.com` |

Use the Render origin only; `/api` is appended automatically. A value ending in `/api` also works.

Click **Save and Deploy**. Cloudflare will give you a URL such as:

`https://ripzan-the-zone.pages.dev`

You can change `VITE_API_URL` later under **Settings → Environment variables**, but you must **redeploy** after changing it because Vite bakes it into the build.

The included `client/public/_redirects` file plus the app’s hash router means refreshing pages will not 404 on Pages.

---

## 4. Create the Neon PostgreSQL database (do this before Render)

1. Go to <https://neon.com> and sign up with GitHub (free plan).
2. Create a project, e.g. `ripzan-zone`.
3. Create a database named `ripzan` (or use the default `neondb`).
4. Copy the **connection string** from the Neon dashboard. Use the pooled string for the app if available. It looks like:

   `postgresql://user:password@ep-xxx.region.aws.neon.tech/ripzan?sslmode=require`

5. Keep this private. It belongs only in Render environment variables and your local migration command.

**Important:** run the data migration (next section) **before** the Render service boots against this database. The API seeds a first admin and two rounds on an empty database; migrating afterward still works, but doing it first avoids overwriting a freshly seeded admin.

---

## 5. Configure Cloudflare R2

1. In Cloudflare dashboard: **R2 → Create bucket**.
2. Bucket name, for example: `ripzan-zone-uploads`.
3. Free tier is enough; do **not** enable a custom domain or paid features.
4. **R2 → Manage R2 API tokens → Create API token**.
5. Use the template **Object read & write**, scope it to your bucket only.
6. Copy:
   - Account ID (R2 overview sidebar)
   - Access Key ID
   - Secret Access Key
   - Bucket name

You do **not** need a public R2 domain. Audio stays private and is streamed through the API, which enforces the existing access rules.

---

## 6. Migrate existing SQLite data and uploads

Run these locally from the project root, where your existing `data/songwars.sqlite` and `uploads/` live. Set the variables for your shell first.

**Windows PowerShell:**

```powershell
$env:DATABASE_URL="postgresql://user:password@ep-xxx.region.aws.neon.tech/ripzan?sslmode=require"
$env:R2_ACCOUNT_ID="your-account-id"
$env:R2_ACCESS_KEY_ID="your-access-key"
$env:R2_SECRET_ACCESS_KEY="your-secret-key"
$env:R2_BUCKET="ripzan-zone-uploads"

npm run db:migrate
npm run uploads:migrate
```

**macOS/Linux:**

```bash
export DATABASE_URL='postgresql://user:password@ep-xxx.region.aws.neon.tech/ripzan?sslmode=require'
export R2_ACCOUNT_ID='your-account-id'
export R2_ACCESS_KEY_ID='your-access-key'
export R2_SECRET_ACCESS_KEY='your-secret-key'
export R2_BUCKET='ripzan-zone-uploads'

npm run db:migrate
npm run uploads:migrate
```

`db:migrate`:

- Creates all PostgreSQL tables if needed.
- Copies users, artist profiles, submissions, Song Wars rounds/matchups/scores, reviews, ratings/feedback, Discord links, notifications, and app metadata.
- Preserves numeric IDs, password hashes, roles, and statuses.
- Is safe to re-run (upserts by primary key and advances sequences).
- Does not delete SQLite data.

`uploads:migrate` copies existing local audio and avatar files into R2.

If PowerShell blocks `npm.ps1`, use `npm.cmd` instead.

---

## 7. Create the Render backend

### Option A — Blueprint (recommended)

1. Render Dashboard → **New → Blueprint**.
2. Connect the same GitHub repository.
3. Render detects `render.yaml`.
4. Fill the secret values in the Blueprint form (they are marked `sync:false`).

### Option B — Manual Web Service

1. Render Dashboard → **New → Web Service**.
2. Connect the GitHub repository.
3. Settings:
   - Name: `ripzan-zone-api`
   - Region: Oregon (or nearest free region)
   - Branch: `main`
   - Runtime: Node
   - Plan: Free
   - Build command: `npm install --prefix server`
   - Start command: `npm run start`
   - Health check path: `/api/health`

### Backend environment variables

Set these in Render (never commit real values):

| Variable | Example / notes |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `TRUST_PROXY` | `1` (required for secure cookies behind Render proxy) |
| `COOKIE_SAMESITE` | `none` (Pages and Render are different sites) |
| `CLIENT_ORIGIN` | `https://ripzan-the-zone.pages.dev` (comma-separate custom domains) |
| `DATABASE_URL` | Neon connection string from step 4 |
| `DB_SSLMODE` | `require` |
| `JWT_SECRET` | Random 32+ char secret |
| `BOT_API_TOKEN` | Different random 16+ char secret for the Discord bot |
| `ADMIN_EMAIL` | Your admin email (first boot only) |
| `ADMIN_PASSWORD` | Strong 12+ char password (first boot only, then remove) |
| `ADMIN_NAME` | `Zone Admin` |
| `R2_ACCOUNT_ID` | From step 5 |
| `R2_ACCESS_KEY_ID` | From step 5 |
| `R2_SECRET_ACCESS_KEY` | From step 5 |
| `R2_BUCKET` | `ripzan-zone-uploads` |
| `R2_REGION` | `auto` |
| `MAX_UPLOAD_MB` | `25` |
| `UPLOAD_DIR` | `/tmp/ripzan-uploads` (fallback only; R2 is permanent) |

Generate secrets locally:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

After the first successful boot, remove `ADMIN_PASSWORD` from Render. The app records `admin_bootstrapped` in the database and will not recreate it.

---

## 8. Connect frontend and backend

1. Copy the Render service URL, e.g. `https://ripzan-zone-api.onrender.com`.
2. In Cloudflare Pages → **Settings → Environment variables**, set `VITE_API_URL` to that URL.
3. In Render, confirm `CLIENT_ORIGIN` contains the exact Cloudflare Pages URL (including `https://`).
4. Redeploy **both** services:
   - Render: **Manual Deploy → Deploy latest commit** (or push a commit)
   - Cloudflare: **Deployments → Redeploy** with the new variable
5. Check the API directly at `https://ripzan-zone-api.onrender.com/api/health`. It should return JSON with `"ok":true` and `"database":"postgres"`. (The Vite `/api` proxy is development-only; Cloudflare Pages talks to Render via `VITE_API_URL`.)

Cross-site login requires `TRUST_PROXY=1`, `COOKIE_SAMESITE=none`, `NODE_ENV=production`, and HTTPS on both sites. All four are set above.

---

## 9. Test artist registration and login

1. Open the Pages URL.
2. Choose **Create Account**.
3. Register with a real email, artist name (2–50 chars), and password (12+ chars).
4. Confirm your avatar/name appears in the header.
5. Sign out, sign back in, and refresh the page — the session should survive.
6. Open browser DevTools → Network; API calls should go to `https://...onrender.com/api/...` with cookies.

---

## 10. Test music submissions

1. Open an open round on the home page or **Song Wars**.
2. Sign in and submit a real MP3/WAV (.uploads are validated by magic bytes, not just extension).
3. Confirm it appears under **My submissions** with `PENDING REVIEW`.
4. Sign in as admin and open the private **Admin** area; the entry should appear in the queue with playable audio.
5. Approve the entry; it should then appear in the public lineup.

---

## 11. Test audio playback

1. In the admin queue, press play on a pending upload — it should start without downloading.
2. As the artist, play your own pending track from **Submit**.
3. As a signed-in member, play an approved track from **Song Wars**.
4. Confirm private/pending audio returns 403 for unrelated artists.
5. Check the rendered `<audio>` element points at `VITE_API_URL/api/audio/...` when deployed cross-origin.

Audio is proxied through the API, so R2 objects are never publicly exposed by guessing URLs.

---

## 12. Test review publishing and existing Song Wars

1. As an artist, create a review request with audio or a public link.
2. As admin, open the queue, play the request, change status to **Open**.
3. As another artist, leave feedback; it should appear on the public review page.
4. Verify admin-only routes return 403 for normal artists.
5. Run a Song Wars matchup: approve two entries, create a matchup, score as judge, finalize, and verify leaderboard/winners. This confirms the original competition flow was not broken.

---

## Optional: Discord bot

The bot code is unchanged except that it talks to the same API. To run it:

1. Create a Discord application/bot at <https://discord.com/developers/applications>.
2. Copy `discord/.env.example` to `discord/.env` and fill `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `GUILD_ID`, `WEBSITE_URL=https://ripzan-the-zone.pages.dev`, `API_BASE=https://ripzan-zone-api.onrender.com`, and the same `BOT_API_TOKEN`.
3. Invite the bot with the `applications.commands` scope.
4. Run with `npm run setup` then `npm run bot`, or deploy `discord/` as a separate Render service.

Free Render web services sleep when idle, so the bot may not respond instantly. A paid/always-on service would be needed for guaranteed 24/7 responsiveness; nothing is purchased here.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Login works on API but not from Pages | Check `CLIENT_ORIGIN`, `TRUST_PROXY=1`, `COOKIE_SAMESITE=none`, `NODE_ENV=production`, and HTTPS on both. |
| API calls still go to localhost | `VITE_API_URL` was not set at **build** time. Set it in Cloudflare and redeploy. |
| Audio 403 across sites | The `<audio>` element must use credentials; `ui.jsx` already sets `crossOrigin="use-credentials"` for internal URLs. Confirm CORS allows your Pages origin with credentials. |
| Uploads disappear after restart | R2 variables are missing/incorrect. The app falls back to local ephemeral storage. |
| Database errors on boot | Confirm `DATABASE_URL` and `DB_SSLMODE=require`; Neon may need the pooled string. |
| First request is slow | Render free and Neon free may scale to zero. Wait a few seconds and retry. |
| Admin cannot log in after migration | Check `admin_bootstrapped` in `app_meta`; use the email that was migrated, or locally set a password via bcrypt and update that user. |

---

## Security notes

- No secret belongs in frontend code. Only `VITE_API_URL` is public.
- Passwords are bcrypt hashes; the API never returns `password_hash`.
- Audio and avatars are stored in R2 but served through authenticated API routes.
- Admin/moderation/judge routes use role checks on every request.
- Uploads are limited by size and validated by file signatures.
- Do not commit `.env`, R2 keys, Neon URLs, or JWT secrets.

---

## Local verification commands

From the project root:

```bash
npm install
npm install --prefix client
npm install --prefix server
npm run build
npm test
```

On Windows PowerShell, if `npm.ps1` is blocked, use `npm.cmd` in place of `npm`.

`npm test` runs the full isolated SQLite smoke test (registration, uploads, approvals, judging, results, community reviews, Discord link/token checks, permissions). It never touches Neon or R2 because the test forces local drivers.

Verification already completed in this codebase:

- `npm run build --prefix client` — passed.
- `npm test --prefix server` — **75 passed, 0 failed**.
- Production-mode boot with `NODE_ENV=production`, `TRUST_PROXY=1`, `COOKIE_SAMESITE=none` — health OK, CORS allowed the Pages origin with credentials, login set `HttpOnly; Secure; SameSite=None`.
- Vite build with `VITE_API_URL=https://ripzan-test.onrender.com` — the value was baked into the bundle correctly, then the default build was restored.

A live Neon/R2/Cloudflare/Render deployment still requires your accounts and credentials; no live deployment has been claimed.
