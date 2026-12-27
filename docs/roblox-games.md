# Our five Roblox games on the site

Dig Out, Launch an AI, Filthy, Big Swing and Bubble Brawl, by A2-OZOLL. They aren't animal games and have no pages of their own here: every
button goes straight to the game on Roblox. The two games with this site's animals are described in `docs/GAMES.md`.

| Where | What stands there |
|---|---|
| `/roblox-games` | Each with one big picture, one sentence and one button. The two older games stand small at the bottom |
| The top bar of every page | "Play on Roblox" leads to `/roblox-games`. On a phone it's the green mark alone, and only where there's room |
| The menu, the home page's tile | lead to `/roblox-games` |
| The home page and `/games` | "Our Roblox games": the five in a row |
| `/tier-list/feral-animal-survival`, `/tier-list/savannah-life`, `/tier-list/pixel-savannah` | "We make Roblox games too": the five under the animals of somebody else's Roblox game (`tiers` in the counter) |
| The end of a round | One card with one game, under everything of the round itself: Extreme Diff, Rare Spawn, Mystery Fighter, Way Too Close, Don't Wake the Lion. The five take turns. English only |

| File | What it is |
|---|---|
| `astro/src/lib/five.mjs` | The list: names, numbers on Roblox, sentences, the age Roblox asks for, the addresses of the files |
| `images/roblox-games/1/` | Pictures, icons and short silent films. Browsers keep them for a year, so something new gets a new name |
| `scripts/images/build-roblox-pictures.mjs`, `astro/src/lib/first-pictures.js` | The picture each game opens with on Roblox, asked for at every build |
| `astro/src/components/RobloxFive.astro` | The five, big or in a row |
| `astro/src/components/OnRoblox.astro`, `scripts/on-roblox.js` | The card after a round and whose turn it is |
| `astro/src/components/Film.astro`, `scripts/loops.js` | A picture that moves once somebody sees it: one at a time, never for somebody who wants no motion |
| `astro/src/lib/counted.mjs` | What's counted: taps by place and game, and how often a card was seen (`docs/tally.md`) |
| `test/roblox-five.test.js`, `scripts/roblox-five.test.js`, `scripts/on-roblox-card.js` | The tests |

**The pictures follow Roblox by themselves.** More people press Play when the game's page opens with the picture they just tapped. So every
build asks Roblox which picture each game shows first. Is it the one whose number stands in `five.mjs` (`picture`), our sharp copy is used
(`<game>-<number>-960.webp`). Any other one is taken from Roblox, 768 wide. No answer: our copies stay. To make a new one sharp: save it as
480 and 960 wide WebP with its new number in the name, and put the number into `five.mjs`. The picture for shared links (`share-2.jpg`) is made by hand.

When Roblox opens them to everybody, change `AGES` in `five.mjs` and the words next to it. A film: 768 x 432, 30 pictures a second, no sound,
about half a megabyte, its index first:

    ffmpeg -i trailer.mp4 -an -filter_complex "[0:v]trim=0:3.55,fps=30,scale=768:432:flags=lanczos,format=yuv420p[o]" -map "[o]" -c:v libx264 -profile:v high -preset veryslow -tune animation -crf 32 -g 120 -movflags +faststart -map_metadata -1 film.mp4

Films and sounds leave the site in two ways (`edge/media.cjs`). A trailer that a player reads in pieces comes from the picture host, which is
filled by hand. Short ones that a page fetches whole (`images/roblox-games`, `images/lion`) stay on Cloudflare with everything else.
