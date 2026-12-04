# Our Roblox games on the site

Where the games show:

- `/games`: the hub, one card per game (`astro/src/pages/games.astro`).
- `/roblox`: the Animal Battle Stats game page (`astro/src/pages/roblox.astro`). It keeps its old address, so its search history and every link to it stay.
- `/games/<slug>`: the page of every other game (`astro/src/pages/games/[slug].astro`), today `/games/who-would-win-animal-quiz`. It passes `otherGame` to the layout, so the header's Play button, which opens Animal Battle Stats on every page, reads "Play ABS on Roblox" there (and the Menu "Play Animal Battle Stats"), not a plain "Play" that reads as that page's game.
- The home page: the Our Roblox games panel (`astro/src/components/HomeGames.astro`).
- The Games item in the top menu and the menu sheet (`astro/src/layouts/Base.astro`), `llms.txt`, and the sitemap (built from the pages, nothing to add).

All of it is built from `astro/src/lib/games.js`.

## One data file per game

| Game | Data file | Page |
| --- | --- | --- |
| Animal Battle Stats: 9 Islands RPG (its Roblox name since 2026-12-03; `shortName` "Animal Battle Stats" for the Menu) | `data/roblox-game.json` (the API, the build and the game sync read it too) | `/roblox` |
| Who Would Win? Animal Quiz | `data/games/who-would-win-animal-quiz.json` | `/games/who-would-win-animal-quiz` |

`status` is one of:

- `"live"`: Play on Roblox buttons, the Roblox links, `InStock` in the structured data.
- `"coming-soon"`: the page and the hub card, with Coming soon in place of Play and no link to Roblox.
- `"hidden"`: off every page, the sitemap and `llms.txt`.

### The quiz went live (2026-12-03)

Who Would Win? Animal Quiz has been public on Roblox since 2026-12-03 (about 3:23 PM), and its data file says `"status": "live"`. A question in `faq` or a fact in `facts` with a `"status"` shows only in that status, so the coming-soon ones ("When does it come out?", "Will it be free?") are kept in the file but no longer shown. A new game starts at `"coming-soon"` and goes live the same way: change its line 4 to `"status": "live",`.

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

Both games have one (2026-12-03): the gameplay-only hover videos made for their Roblox pages, as `images/games/<slug>/trailer.mp4` (see `src` below). For a YouTube trailer instead:

Put the video's 11-character YouTube id there in quotes: for `https://www.youtube.com/watch?v=AbCdEfGhIjK` or `https://youtu.be/AbCdEfGhIjK` it is `"AbCdEfGhIjK"`. Also fill in `uploadDate` (the day the video went up, `"2026-12-20"`) and `duration` (`"PT1M30S"` for 1 minute 30 seconds); search engines want both for a video.

That is all. On the next build:

- The slot on the hub, the game's page and (for the first game with a trailer) the home page turns from "Official trailer: Coming soon" into a play button on the game's key art.
- Nothing loads from YouTube until a visitor presses play; then the player (`youtube-nocookie.com`) takes the same 16:9 box, so nothing on the page moves.
- The pages emit `VideoObject` structured data, and the game's `VideoGame` data points at it.

Optional:

- `poster`: our own picture for the slot instead of the key art, a path like `"/images/games/<slug>/trailer-poster.webp"` (1280x720 or larger, 16:9). Never YouTube's thumbnail: that would load from YouTube on every visit.
- `src` instead of `youtubeId`: a video file we host, `"/images/games/<slug>/trailer.mp4"` (H.264, under 20 MB: a test checks), shown on the key art (or `poster`) until it is pressed. Both trailers are made this way from the Roblox hover videos, which are silent, so they have no audio track:

```
ffmpeg -i <hover video>.mp4 -vf "scale=1280:720:flags=lanczos" -c:v libx264 -preset slow -crf 26 -profile:v high -level:v 4.0 -pix_fmt yuv420p -g 60 -movflags +faststart -an images/games/<slug>/trailer.mp4
```

  The sources: `Documents/ChatGPT/Animal Battle Stats Roblox/assets/roblox/store-page/hover-video/abs-hover-v2.mp4` (20.5 s, `"duration": "PT21S"`) and `Documents/Roblox Workflow/03_Games/game-02/trailer/g2-hover-v3.mp4` (27.2 s, `"PT27S"`).

## Art

`images/games/<slug>/` holds each game's icon, key art, gallery pictures and link preview, as WebP at two or three widths (`<name>-<width>.webp`). An image entry in the data names the largest file; the site builds the smaller sizes from `widths`.

They are copies of approved art, made by `node scripts/games/import-art.mjs`. It only reads the sources and writes into `images/games/`; run it again after the art changes.

The site shows what each game's Roblox page shows (checked 2026-12-03 with `https://games.roblox.com/v2/games/<universe id>/media`):

- Animal Battle Stats: 9 Islands RPG: its icon (the ABS letters, `store-page/2026-12-03/live/live-icon.png`) and its one thumbnail, the gorilla card at -98 (asset 135218022731760, full size in `store-page/hover-video/title/live-thumb-1-gorilla-98.png`), both in `Documents/ChatGPT/Animal Battle Stats Roblox/assets/roblox/`. The thumbnail is its key art and the hub's link preview; it has no other pictures, as on Roblox. (`docs/STORE_PAGE.md` in that folder says what is live.)
- Who Would Win? Animal Quiz: the icon and thumbnails 1 and 2 with the lion retouched on 2026-12-03 (`Documents/Roblox Workflow/03_Games/game-02/art/generated/2026-12-03-lion-retouch/`), then thumbnails 3 and 4 (orca, gorilla) from `2026-12-02-thumbnails/`. Never the old lion pictures (the `v2-` icon and thumbnails 1 and 2): the photo showed the lion's private parts. Roblox still lists two of them (98803446136222, 118529982067415) until the owner deletes them, so the site never takes the quiz's pictures from Roblox. The animals in them are this site's own photo cutouts, credited on `/credits`; provenance in that folder's `art/SOURCES.md`, ids in `03_Games/game-02/LAUNCH_PAGE.md`.

## A new game

1. Copy `data/games/who-would-win-animal-quiz.json` to `data/games/<slug>.json` and fill it in from the game's approved store text. Start at `"status": "coming-soon"`.
2. Add its art to `scripts/games/import-art.mjs` and run it.
3. Build: the hub, its page, the sitemap and `llms.txt` pick it up. `order` sets its place on the hub.
