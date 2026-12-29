# Our Roblox games on the site

`astro/src/lib/five.mjs` lists the games in display order. Only open games get a tile, a picture in the build, a link and a place in the
counter. Extreme Diff is a live duel with the same animals, fights and seven opponents a day as the site. Both players type an animal
that wins by as little as possible. The other games are Dig Out, Launch an AI, Filthy, Big Swing and Bubble Brawl.
The two older animal games have their own pages here, described in `docs/GAMES.md`.

## On the day it opens

1. Check that the Roblox page for place `120502113093969` lets players in and that the age line still fits.
2. In `astro/src/lib/five.mjs`, change the one line with `open: false` to `open: true` and fill in `newsAt` on that line with the actual UTC time in ISO format ending in `Z`.
3. Build and check the site, then release the pages, server and edge counter together. To undo it, restore the line and release again.

## Where the games appear

| Where | What stands there |
|---|---|
| `/roblox-games` | Each with one big picture, one sentence and one button. The two older games stand small at the bottom |
| The top bar of every page | "Play on Roblox" leads to `/roblox-games`. On a phone it's the green mark alone, and only where there's room |
| The menu, the home page's tile | lead to `/roblox-games` |
| The home page and `/games` | "Our Roblox games": the open games in a row |
| `/tier-list/feral-animal-survival`, `/tier-list/savannah-life`, `/tier-list/pixel-savannah` | The same row under the animals. With Extreme Diff first, the heading is "We make an animal game on Roblox too" (`tiers` in the counter) |
| The end of a round | One card with one game, under everything of the round itself: Extreme Diff, Rare Spawn, Mystery Fighter, Way Too Close, Don't Wake the Lion and Wrong Size. Open games take turns in English. An open Extreme Diff always follows its own rounds, including extras and friends’ rounds, without spending a turn |

| File | What it is |
|---|---|
| `astro/src/lib/five.mjs` | The list: names, numbers on Roblox, sentences, ages, news time and file addresses |
| `images/roblox-games/1/` | Pictures, icons and short silent films. Browsers keep them for a year, so something new gets a new name |
| `scripts/images/build-roblox-pictures.mjs`, `astro/src/lib/first-pictures.js` | The picture each game opens with on Roblox, asked for at every build |
| `astro/src/components/RobloxFive.astro` | `RobloxGames`, big or in a row. The filename keeps the existing Astro styles and script addresses |
| `astro/src/components/OnRoblox.astro`, `scripts/on-roblox.js` | The card after a round and whose turn it is |
| `astro/src/components/Film.astro`, `scripts/loops.js` | A picture that moves once somebody sees it: one at a time, never for somebody who wants no motion |
| `astro/src/lib/counted.mjs` | What's counted: taps by place and game, and how often a card was seen (`docs/tally.md`) |
| `test/roblox-five.test.js`, `scripts/roblox-five.test.js`, `scripts/on-roblox-card.js` | The tests |

The games-like pages link directly to the duel beside the other ways to play with friends. The opposite page has no such section.
The league box and the `/live` redirect do not change. The news line in `data/news-lines.json` uses `extreme_diff` for its time.
`lib/news.js` includes it only with an open game and a timestamp. The counter gets just the IDs at build time (`astro.config.mjs`).

Run `node --test test/roblox-five.test.js` and `node scripts/roblox-five.test.js` against a matching build with each setting.

**The pictures follow Roblox by themselves.** More people press Play when the game's page opens with the picture they just tapped. So every
build asks Roblox which picture each game shows first. Is it the one whose number stands in `five.mjs` (`picture`), our sharp copy is used
(`<game>-<number>-960.webp`). Any other one is taken from Roblox, 768 wide. No answer: our copies stay. To make a new one sharp: save it as
480 and 960 wide WebP with its new number in the name, and put the number into `five.mjs`. The picture for shared links (`share-2.jpg`) is made by hand.

When Roblox opens them to everybody, change `AGES` in `five.mjs` and the words next to it. With `film: false` a picture stays still. To add the Extreme Diff film,
put `extreme-diff.mp4` beside the pictures and set `film: true`. A film: 768 x 432, 30 pictures a second, no sound,
about half a megabyte, its index first:

    ffmpeg -i trailer.mp4 -an -filter_complex "[0:v]trim=0:3.55,fps=30,scale=768:432:flags=lanczos,format=yuv420p[o]" -map "[o]" -c:v libx264 -profile:v high -preset veryslow -tune animation -crf 32 -g 120 -movflags +faststart -map_metadata -1 film.mp4

Films and sounds leave the site in two ways (`edge/media.cjs`). A trailer that a player reads in pieces comes from the picture host, which is
filled by hand. Short ones that a page fetches whole (`images/roblox-games`, `images/lion`) stay on Cloudflare with everything else.
