# THE ZONE

A working head-to-head music competition platform: responsive React/Vite website, Express API, real audio uploads, judge-only scoring, and a Discord slash-command bot. “Song Wars” is the competition inside The Zone. There is no demo/placeholder content — only data entered through the platform is shown.

Local development uses SQLite. Production uses Neon PostgreSQL and Cloudflare R2 via [`DEPLOYMENT.md`](./DEPLOYMENT.md) for free public hosting on Cloudflare Pages + Render.

## Features

**Competition**
- Artist registration, sign-in, profiles, bios, and profile pictures.
- Direct audio upload (MP3, WAV, FLAC, OGG, M4A, AAC) or public track links.
- Themed rounds with deadlines and moderator approval.
- Head-to-head matchups between approved entries.
- Judge-only scoring with five categories worth 10 points each: lyrics/creativity, flow/delivery, production/mixing, originality, overall impact.
- Automatic totals, winner selection, and documented tie-breakers.
- Leaderboard (3 points per win, 1 per loss, plus judge points), verified results, and past winners.
- Separate music-review lane with community feedback — never mixed into competition scores.

**Roles**
- `artist` — submit, review, and participate.
- `judge` — private judge desk and scorecards.
- `moderator` — approvals, rounds, matchups, and moderation.
- `admin` — all moderator tools plus user roles and judge access.

**Discord**
- `/submit`, `/review`, `/link`, `/profile`, `/help-songwars`, `/setup-songwars`.
- Automatic role/channel creation on first boot when `AUTO_SETUP=true`.
- Notifications for new submissions, approvals/rejections, reviews, round openings, matchup announcements, and finalized results.
- Website ↔ Discord account linking with one-time codes and role sync.

## Branding and artist links

The site brand is **The Zone**; **Song Wars** is the competition. Site-level branding, the featured artist, and the footer links live in `client/src/site.js`. Leave any social URL empty to hide it. The browser title and meta description are in `client/index.html`.

## Requirements

- **Node.js 22.5 or newer** for local SQLite development (the API uses built-in `node:sqlite`). Production with `DATABASE_URL` set uses PostgreSQL and does not need `node:sqlite`. Node 22 LTS or 24+ is recommended.
- npm.
- A Discord application only if you want the bot. Discord testing requires your own token and server.

## Quick start

From the project root:

```bash
npm run setup
```

Create the API environment file and edit it:

```bash
copy server\.env.example server\.env
```

At minimum, set:

- `JWT_SECRET` — random value, 32+ characters.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` — the first admin account. Password must be 12+ characters.
- `CLIENT_ORIGIN` — `http://localhost:5173` for local development.
- `BOT_API_TOKEN` — random value, 16+ characters (shared with the bot).

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Start the API and website in two terminals:

```bash
npm start          # API on http://localhost:4000
npm run dev --prefix client
```

Open `http://localhost:5173`. The API health check is `http://localhost:4000/api/health`.

On the first API start the database is created, the admin account is seeded from `server/.env`, and two example rounds are created. That admin seed runs **once**: after the first admin exists, the values are ignored and the bootstrap is marked complete in the database. Change the admin password from the profile page, then remove `ADMIN_PASSWORD` from `server/.env`.

## Tests

The API has an end-to-end smoke test. It starts its own server on a random port with a throwaway database and upload directory, so it never touches live data:

```bash
npm test
```

The suite covers registration/login, profile updates, invalid uploads, real audio uploads, moderation, matchup creation, multi-judge scoring, finalization and tie-breaks, results/leaderboard, reviews, Discord linking and bot endpoints, notification delivery, and authorization failures. Current result: **75 passed, 0 failed**.

Check bot configuration without connecting to Discord:

```bash
node discord/bot.js --check
```

It verifies the token/API settings and whether the API is reachable. Missing Discord values are reported as `MISS` until you fill them in.

## Judging and results

- Each judge scores both entries in a matchup across the five categories (0–10 each).
- Maximum per entry per judge: **50 points**.
- A matchup total is the sum of every judge's score for that entry.
- Finalization is blocked until every judge who scored one side has scored both sides.
- Ties are resolved by: total **overall impact** → total **lyrics** → earliest submission ID.
- Only finalized matchups affect the leaderboard and results. A win is 3 points, a loss is 1 point. “Judge points” shows the total score judges gave that artist's entries.

## Environment

`server/.env`:

| Variable | Purpose |
|---|---|
| `PORT` | API port (default `4000`). |
| `NODE_ENV` | Set to `production` on Render; enables secure cookies. |
| `CLIENT_ORIGIN` | Allowed website origin(s), comma-separated. |
| `TRUST_PROXY` | Set to `1` behind Render/HTTPS proxies so secure cookies work. |
| `COOKIE_SAMESITE` | `none` for Cloudflare Pages → Render; local default is `lax`. |
| `DATABASE_URL` | PostgreSQL/Neon connection string. Leave empty for local SQLite. |
| `DB_SSLMODE` | `require` for Neon (default). |
| `JWT_SECRET` | Session signing secret, 32+ characters. Required. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | First admin account. Used only for the one-time bootstrap; ignored after an admin exists. |
| `DATA_DIR` | Database directory for local SQLite. Relative paths resolve from the project root. |
| `DB_FILE` | Optional explicit SQLite file path for local development. |
| `UPLOAD_DIR` | Upload fallback directory. Relative paths resolve from the project root. |
| `MAX_UPLOAD_MB` | Audio size limit (default `25`). |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` | Cloudflare R2 credentials. Leave empty for local disk storage. |
| `BOT_API_TOKEN` | Shared secret for bot → API requests. |

`discord/.env`:

| Variable | Purpose |
|---|---|
| `DISCORD_TOKEN` | Bot token from the Discord Developer Portal. Never commit it. |
| `DISCORD_CLIENT_ID` | Application/client ID. |
| `GUILD_ID` | Your Discord server ID. |
| `WEBSITE_URL` | Public website URL used in bot messages. |
| `BOT_API_TOKEN` | Must exactly match `server/.env`. |
| `API_BASE` | API base URL, e.g. `http://localhost:4000`. |
| `ANNOUNCEMENTS_CHANNEL_ID` etc. | Optional explicit channel IDs. |
| `AUTO_SETUP` | `true` creates roles/channels automatically; `false` waits for `/setup-songwars`. |

## Discord setup

1. Create an application and bot at the [Discord Developer Portal](https://discord.com/developers/applications).
2. Copy the bot token and application ID into `discord/.env`.
3. Invite the bot with scopes `bot` and `applications.commands`.
4. Grant **View Channels, Send Messages, Embed Links, Read Message History, Manage Channels, Manage Roles** in the server. No privileged intents are used.
5. Set `GUILD_ID` and start the bot:

```bash
npm run bot
```

With `AUTO_SETUP=true`, the bot creates:

- Category: `SONG WARS`
- Roles: `Song Wars Admin`, `Song Wars Moderator`, `Song Wars Judge`, `Song Wars Artist`
- Channels: `song-wars-announcements`, `song-wars-submissions`, `song-wars-reviews`, `song-wars-matchups`, `song-wars-results`, `song-wars-judge-desk` (private), `song-wars-staff` (private)

Run `/setup-songwars` manually if automatic setup is disabled. Channel and role IDs are saved in `discord/config.json`.

**Linking accounts:** sign in on the website → Profile → Generate Discord link code → `/link code:XXXXXXXX`. The bot links the account and syncs roles. `/submit` and `/review` require a linked account so entries are tied to a real artist.

## API overview

All routes are under `/api`. Public routes still enforce privacy rules for pending entries and review requests.

| Area | Routes |
|---|---|
| Health/stats | `GET /health`, `GET /stats` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET/PATCH /me`, `POST /me/avatar`, `POST /me/password` |
| Discord link | `POST /me/discord/code`, `DELETE /me/discord` |
| Public | `GET /rounds`, `GET /rounds/:id`, `GET /submissions`, `GET /matchups`, `GET /leaderboard`, `GET /winners`, `GET /users/:id/profile` |
| Submissions | `POST /submissions`, `GET /submissions/mine`, `DELETE /submissions/:id` |
| Reviews | `POST /reviews`, `GET /reviews`, `GET /reviews/:id`, `POST /reviews/:id/feedback`, `DELETE /reviews/:id` |
| Audio | `GET /audio/submission/:id`, `GET /audio/review/:id` (authorized, never public static files) |
| Judging | `GET /judge/matchups`, `GET /judge/matchups/:id`, `POST /judge/matchups/:id/scores` |
| Admin | `GET /admin/overview`, `GET /admin/queue`, `PATCH/DELETE /admin/submissions/:id`, `PATCH /admin/reviews/:id`, rounds and matchups CRUD, `POST /admin/matchups/:id/finalize`, `GET /admin/users`, `PATCH /admin/users/:id/role` |
| Bot | `GET /bot/context`, `POST /bot/link`, `GET /bot/linked/:discordId`, `GET /bot/members`, `POST /bot/submit`, `POST /bot/reviews`, `GET /bot/notifications`, `POST /bot/notifications/ack` |

## Data and backups

Local development:

- Database: `data/songwars.sqlite` (plus WAL files while running).
- Audio: `uploads/audio/`.
- Avatars: `uploads/avatars/`.

Paths are anchored to the project root, so starting the API from the project root or from `server/` uses the same data. Stop the API before copying those files, and keep `data/`, `uploads/`, and all `.env` files out of source control.

Production uses Neon PostgreSQL (`DATABASE_URL`) and Cloudflare R2 (`R2_*`). `npm run db:migrate` and `npm run uploads:migrate` copy the existing SQLite data/files without deleting the originals. See [`DEPLOYMENT.md`](./DEPLOYMENT.md).

## Security notes

- Sessions use an httpOnly JWT cookie. Local default is SameSite=Lax; production uses `Secure; SameSite=None` for Cloudflare Pages → Render.
- Passwords are bcrypt-hashed. Login and registration are rate limited.
- Uploads are checked by magic bytes, size, and extension; audio and avatars are never served from a public static folder.
- Pending submissions and reviews are visible only to the owner, staff, and authorized judges.
- Judges and staff cannot score their own entries. Only judges determine winners; artists cannot vote.
- Admin and judge routes are role-gated. Bot routes require the shared `BOT_API_TOKEN`.
- Do not commit tokens, passwords, `.env` files, the database, or uploads.

## Production notes

- Follow [`DEPLOYMENT.md`](./DEPLOYMENT.md) for Cloudflare Pages + Render + Neon PostgreSQL + Cloudflare R2 on free tiers.
- Serve the website and API over HTTPS, with `NODE_ENV=production`, `TRUST_PROXY=1`, `COOKIE_SAMESITE=none`, and the exact `CLIENT_ORIGIN`.
- Set `VITE_API_URL` at Cloudflare **build** time to the Render origin, then redeploy.
- Audio and avatars live in R2 in production and are streamed through authorized API routes; Render local storage is only a fallback.
- Rotate the seeded admin password and all shared secrets before launch, then remove `ADMIN_PASSWORD`.
- The Discord bot needs to stay running for slash commands and notifications. Free Render web services sleep; use an always-on host if you need guaranteed 24/7 responses.
- This build does not include email verification, password reset, OAuth, or malware scanning. Add those before opening public uploads at scale.
