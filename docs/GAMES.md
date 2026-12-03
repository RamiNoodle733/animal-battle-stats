# Our Roblox games on the site

Where the games show:

- `/games`: the hub, one card per game (`astro/src/pages/games.astro`).
- `/roblox`: the Animal Battle Stats game page (`astro/src/pages/roblox.astro`). It keeps its old address, so its search history and every link to it stay.
- `/games/<slug>`: the page of every other game (`astro/src/pages/games/[slug].astro`), today `/games/who-would-win-animal-quiz`. It passes `otherGame` to the layout, so the header's Play button, which opens Animal Battle Stats on every page, reads "Play ABS on Roblox" there (and the Menu "Play Animal Battle Stats"), not a plain "Play" next to a game that is not out.
- The home page: the Our Roblox games panel (`astro/src/components/HomeGames.astro`).
- The Games item in the top menu and the menu sheet (`astro/src/layouts/Base.astro`), `llms.txt`, and the sitemap (built from the pages, nothing to add).

All of it is built from `astro/src/lib/games.js`.

## One data file per game

| Game | Data file | Page |
| --- | --- | --- |
| Animal Battle Stats | `data/roblox-game.json` (the API, the build and the game sync read it too) | `/roblox` |
| Who Would Win? Animal Quiz | `data/games/who-would-win-animal-quiz.json` | `/games/who-would-win-animal-quiz` |

`status` is one of:

- `"live"`: Play on Roblox buttons, the Roblox links, `InStock` in the structured data.
- `"coming-soon"`: the page and the hub card, with Coming soon in place of Play and no link to Roblox.
- `"hidden"`: off every page, the sitemap and `llms.txt`.

### The quiz goes live

Change line 4 of `data/games/who-would-win-animal-quiz.json` from `"status": "coming-soon",` to `"status": "live",`. That is the whole change: its `placeId` is already there, so Play on Roblox points at the right place, and the page title, description, buttons, structured data and `llms.txt` follow the status. A question in `faq` or a fact in `facts` with a `"status"` shows only in that status, so "When does it come out?" gives way to "Where do I play it?", and "Will it be free?" (it will be free to play when it opens) to "Is it free?", by themselves. Until then nothing on the site says it can be played now.

The Animal Battle Stats game has one more check: the build asks Roblox whether the place is public (`ROBLOX_GAME_PUBLIC`, `scripts/roblox/game-public.js`), so a private place never gets a Play button.

## How to add a trailer

Each data file has a `trailer` block:

```json
"trailer": {
  "youtubeId": null,
  "src": null,
  "poster": null,
  "uploadDate": null,
  "duration": null
}
```

- Animal Battle Stats: `"youtubeId"` is line 19 of `data/roblox-game.json`.
- Who Would Win? Animal Quiz: `"youtubeId"` is line 38 of `data/games/who-would-win-animal-quiz.json`.

Put the video's 11-character YouTube id there in quotes: for `https://www.youtube.com/watch?v=AbCdEfGhIjK` or `https://youtu.be/AbCdEfGhIjK` it is `"AbCdEfGhIjK"`. Also fill in `uploadDate` (the day the video went up, `"2026-12-20"`) and `duration` (`"PT1M30S"` for 1 minute 30 seconds); search engines want both for a video.

That is all. On the next build:

- The slot on the hub, the game's page and (for the first game with a trailer) the home page turns from "Official trailer: Coming soon" into a play button on the game's key art.
- Nothing loads from YouTube until a visitor presses play; then the player (`youtube-nocookie.com`) takes the same 16:9 box, so nothing on the page moves.
- The pages emit `VideoObject` structured data, and the game's `VideoGame` data points at it.

Optional:

- `poster`: our own picture for the slot instead of the key art, a path like `"/images/games/<slug>/trailer-poster.webp"` (1280x720 or larger, 16:9). Never YouTube's thumbnail: that would load from YouTube on every visit.
- `src` instead of `youtubeId`: a video file we host, `"/images/games/<slug>/trailer.mp4"` (H.264, under about 20 MB), with a `poster`.

## Art

`images/games/<slug>/` holds each game's icon, key art, gallery pictures and link preview, as WebP at two or three widths (`<name>-<width>.webp`). An image entry in the data names the largest file; the site builds the smaller sizes from `widths`.

They are copies of approved art, made by `node scripts/games/import-art.mjs`. It only reads the sources and writes into `images/games/`; run it again after the art changes.

- Animal Battle Stats: the store icon (`assets/roblox/icon/icon_v4_1024.png`) and the 2026-11-14 store thumbnails (`assets/roblox/thumbnails/2026-11-14/`) from the game's own folder, `Documents/ChatGPT/Animal Battle Stats Roblox`. The icon's two photos are CC BY-SA; their credit is on `/roblox`.
- Who Would Win? Animal Quiz: the v2 store icon and the four v2 thumbnails in `Documents/Roblox Workflow/03_Games/game-02/art/generated/2026-12-02-thumbnails/`, approved by the owner on 2026-12-02 ("All four, icon 1"). The animals in them are this site's own photo cutouts, credited on `/credits`. Their provenance is in that folder's `art/SOURCES.md`.

## A new game

1. Copy `data/games/who-would-win-animal-quiz.json` to `data/games/<slug>.json` and fill it in from the game's approved store text. Start at `"status": "coming-soon"`.
2. Add its art to `scripts/games/import-art.mjs` and run it.
3. Build: the hub, its page, the sitemap and `llms.txt` pick it up. `order` sets its place on the hub.
