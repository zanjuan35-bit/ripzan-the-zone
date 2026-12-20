# Discord quick setup

See the main `README.md` and `SERVER-SETUP.md` for the full role matrix, environment variables, and permissions.

## Fast path

1. Fill in `discord/.env` (`DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `GUILD_ID`, `BOT_API_TOKEN`).
2. Invite the bot with scopes `bot` and `applications.commands`, and grant Manage Channels / Manage Roles for automatic setup.
3. Start `npm run bot` from the project root.
4. With `AUTO_SETUP=true` the bot creates the category, four roles, and seven channels. Otherwise run `/setup-songwars` as a server administrator.

Roles created: `Song Wars Admin`, `Song Wars Moderator`, `Song Wars Judge`, `Song Wars Artist`.

Channels created under `SONG WARS`:

- `song-wars-announcements`
- `song-wars-submissions`
- `song-wars-reviews`
- `song-wars-matchups`
- `song-wars-results`
- `song-wars-judge-desk` (private: judges, moderators, admins)
- `song-wars-staff` (private: moderators, admins)

## Link accounts before submitting

Website → **My profile** → **Generate Discord link code** → `/link code:XXXXXXXX`.

Submission and review commands require a linked website account so entries belong to a real artist.

## Suggested pinned message for `song-wars-submissions`

> **SONG WARS — ENTRY FORMAT**
> Link your account first, then use `/submit title:<track> link:<public https link> round:<round name> notes:<optional>`.
> One entry per artist per round. Submit only work you own or are authorized to share. Entries stay pending until a moderator approves them. Do not post private files, personal information, or links that require downloads.

## Suggested pinned message for `song-wars-reviews`

> **MUSIC REVIEW REQUEST**
> Link your account first, then use `/review link:<public https link> genre:<genre> feedback:<what you want feedback on>`.
> Music reviews are separate from Song Wars scores. Be clear about what you want feedback on (writing, production, mix, delivery, arrangement). Return the favor by reviewing another artist's work. Keep feedback constructive.
