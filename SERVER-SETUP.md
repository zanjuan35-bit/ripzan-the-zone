# Server setup — The Zone

This guide covers a local install and a small production deployment. See `README.md` for features, roles, and the API overview.

## 1. Install

Requirements: **Node.js 22.5+** and npm.

```bash
npm run setup
```

This installs root, API, website, and bot dependencies.

## 2. Configure the API

```bash
copy server\.env.example server\.env
```

Edit `server/.env`:

```ini
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
JWT_SECRET=<random 32+ chars>
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=<unique 12+ chars>
ADMIN_NAME=Song Wars Admin
DATA_DIR=./data
UPLOAD_DIR=./uploads
MAX_UPLOAD_MB=25
BOT_API_TOKEN=<random 16+ chars>
```

Generate secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

`DATA_DIR` and `UPLOAD_DIR` are resolved from the project root, even if you start the API from `server/`. The first admin is only seeded when no admin exists and the bootstrap has not already run. Change its password from the profile page after signing in, then remove `ADMIN_PASSWORD` from `server/.env`; later restarts will not recreate or overwrite the account.

## 3. Run locally

Terminal 1:

```bash
npm start
```

Terminal 2:

```bash
npm run dev --prefix client
```

- Website: `http://localhost:5173`
- API health: `http://localhost:4000/api/health`

The first API start creates `data/songwars.sqlite`, the admin account, and two example rounds. No fake artists, submissions, scores, or leaderboard rows are created.

## 4. Verify the installation

```bash
npm test
```

This starts an isolated API instance with a temporary database and exercises the full flow. It does not modify live data.

Bot-only configuration check:

```bash
node discord/bot.js --check
```

## 5. Build the website

```bash
npm run build
```

Output: `client/dist/`. The API also serves the built client when present.

## 6. Discord bot

```bash
copy discord\.env.example discord\.env
```

Fill in:

- `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `GUILD_ID`
- `WEBSITE_URL` (e.g. `https://songwars.example.com`)
- `API_BASE` (e.g. `https://api.songwars.example.com`)
- `BOT_API_TOKEN` — exactly the same value as `server/.env`

Invite the bot with scopes `bot` and `applications.commands`, and grant:

- View Channels
- Send Messages
- Embed Links
- Read Message History
- Manage Channels (only for automatic setup)
- Manage Roles (only for automatic setup and role sync)

No privileged intents are needed. Start it:

```bash
npm run bot
```

With `AUTO_SETUP=true` it creates the `SONG WARS` category, the four `Song Wars *` roles, and the seven `song-wars-*` channels. If automatic creation is disabled, run `/setup-songwars` as a server administrator. IDs are stored in `discord/config.json`.

## 7. Production checklist

- Put the website and API behind HTTPS. Set `NODE_ENV=production` and the exact `CLIENT_ORIGIN`.
- Use a reverse proxy with request-size limits; keep `MAX_UPLOAD_MB` realistic.
- Persist both `data/` and `uploads/` on durable storage and back them up together.
- Keep `server/.env`, `discord/.env`, `data/`, and `uploads/` private and out of version control.
- Replace the seeded admin password and rotate `JWT_SECRET` / `BOT_API_TOKEN`.
- Keep the Discord bot running for commands, notifications, and role sync.
- Add malware scanning or managed object storage before accepting untrusted public uploads at scale.

## Troubleshooting

**`FATAL: JWT_SECRET must be set...`**
`server/.env` is missing or `JWT_SECRET` is shorter than 32 characters.

**`Sign in required` from bot endpoints**
Use the `X-Bot-Token` header with the same value as `BOT_API_TOKEN`. Restart the API after editing `.env`.

**Bot reports `MISS token/clientId/guildId`**
Replace the placeholders in `discord/.env` with real values from the Discord Developer Portal.

**Uploads reject a valid file**
The server validates the file signature, not just the extension. Use a real MP3/WAV/FLAC/OGG/M4A/AAC file under `MAX_UPLOAD_MB`.

**Audio will not play**
Audio is private. Sign in with an account that owns the entry, is staff, or is a judge. Approved entries are available to signed-in members.
