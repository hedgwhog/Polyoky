## Polyoky

Karaoke with friends on one screen: songs play from Spotify, timed lyrics come from [LRCLIB](https://lrclib.net), and the lines are split between 1–4 singers.

### Requirements

- Spotify Premium (only for the person running it)
- A desktop browser (Chrome works best). Phone browsers can't play Spotify music.
- Node.js 20 or newer
- A free Spotify developer app (see below)

## Spotify app

1. Open <https://developer.spotify.com/dashboard> and press **Create app**.
2. Add the Redirect URIs `http://127.0.0.1:5173/callback` (local) and `https://your-domain/callback` (hosted). Spotify doesn't accept `localhost`.
3. Tick **Web API** and **Web Playback SDK**, save, and copy the **Client ID**.
4. Copy `.env.example` to `.env` and fill in `VITE_SPOTIFY_CLIENT_ID`.

Only people added under **User Management** in the dashboard can log in. Everyone else can use their own Spotify app: the login page has a step-by-step guide.

## Run locally

```sh
npm install
npm run dev
```

Open http://127.0.0.1:5173 (use `127.0.0.1`, not `localhost`, or the Spotify login won't come back).

`npm test` runs the tests, `npm run build` makes the website in `dist/`.

## Host it

Polyoky is a static website: no server code and no database.

1. Run `npm run build`.
2. Upload everything inside `dist/` to the root of your (sub)domain, including the hidden `.htaccess` (in Finder: Cmd+Shift+.).
3. Use HTTPS. Spotify requires it.

On every new upload, replace `assets/` completely: the file names change with every build.

## Your data

Everything stays in the browser on the computer you sing on:

- settings, players, sync nudges and the Spotify login: localStorage
- group photos: IndexedDB, until you delete them (Home → Photos)

There is no Polyoky server, and lyrics are never stored.

## Make it yours

- `public/photos/placeholder.jpg`: your group photo, shown until the first photo of the night
- `src/guests.ts`: the first names on your Spotify guest list, and the contact email on the login page
- `src/poses.ts` and `public/poses/`: poses for the group photo

MIT license.
