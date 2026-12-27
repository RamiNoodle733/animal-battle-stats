# Animal Battle Stats - Architecture Documentation

## Overview

Animal Battle Stats is a web application for comparing animal statistics, running tournaments, and community interaction. Every public page is built to static HTML by [Astro](https://astro.build); interactive features are small client scripts that call the serverless API.

---

## Directory Structure

```
animal-stats/
├── astro/                  # The website (Astro, static output)
│   ├── public/             # Files served as-is
│   └── src/
│       ├── pages/          # One file per route (see Routes below)
│       ├── components/     # Game screens and widgets (HoloCard, Meters, Arena, VsScreen, ...)
│       ├── layouts/
│       │   └── Base.astro  # HUD, menus, SEO/social metadata, JSON-LD, abs-version meta
│       ├── scripts/        # Client scripts, bundled by Astro into /_astro/*.js
│       ├── lib/            # Build-time data: catalogue, matchups, categories, credits
│       └── styles/abs.css  # Design system
│
├── js/
│   └── battle-engine.js    # Matchup model (UMD): used by pages, client scripts and tests
│
├── api/                    # Serverless API endpoints (Vercel)
│   ├── animals.js          # Animal CRUD operations
│   ├── auth.js             # Authentication endpoints
│   ├── battles.js          # Battle/fight endpoints
│   ├── chat.js             # Community chat
│   ├── comments.js         # Animal comments
│   ├── community.js        # Community features
│   ├── random.js           # Random animal selection
│   ├── rankings.js         # Power rankings & voting
│   ├── search.js           # Animal search
│   ├── stats.js            # Site statistics
│   └── votes.js            # Voting system
│
├── lib/                    # Backend shared libraries
│   ├── auth.js             # Auth utilities (JWT, validation)
│   ├── collection.js       # The card collection's rules: cards, prices, starters, card of the day
│   ├── page-labels.js      # Names pages for people ("Cassowary", "Lion vs Tiger")
│   ├── roblox-game.js      # The Roblox game's public numbers and leaderboards
│   ├── roblox-save.js      # Reads a linked player's game save (Open Cloud) into a trainer card
│   ├── roblox-sync.js      # Keeps that card on the user and brings game animals into the collection
│   ├── site-events.js      # Stores every site event (visits, votes, comments) in SiteActivity
│   ├── tracking-settings.js # Accounts hidden from the owner's Events view
│   ├── mongodb.js          # Database connection
│   ├── xpSystem.js         # XP/leveling system
│   └── models/             # Mongoose models
│       ├── Animal.js       # Animal schema
│       ├── BattleStats.js  # Battle statistics
│       ├── ChatMessage.js  # Chat messages
│       ├── Comment.js      # Animal comments
│       ├── RankHistory.js  # Ranking history
│       ├── SiteStats.js    # Site-wide stats
│       ├── Vote.js         # User votes
│       └── XpClaim.js      # XP claims tracking
│
├── discord/                # Extreme Diff inside Discord: its own Cloudflare Worker and page (discord/SETUP.md)
│
├── scripts/                # Build, development & migration scripts
│   ├── build-production.js # Production build into dist/
│   ├── preview-dist.js     # Local preview of dist/ with vercel.json routing
│   ├── migrations/         # Database migrations
│   ├── data-tools/         # Data import/export tools
│   └── assets/             # Audited, dry-run-first animal image pipeline
│
├── data/                   # Research profiles, image metadata, Roblox game data
├── images/                 # Static images
├── animal_stats.json       # Canonical animal catalogue
├── manifest.json           # PWA manifest
├── vercel.json             # Vercel configuration (build, redirects, rewrites, headers)
└── package.json            # Dependencies
```

---

## Frontend

### Pages
Each route is an Astro page in `astro/src/pages/`. The build writes one HTML file per page (`build.format: 'file'`) and Vercel serves them without the `.html` extension (`cleanUrls`).

| Route | Source |
|-------|--------|
| `/` | `index.astro` |
| `/stats`, `/stats/<animal>` | `stats.astro`, `stats/[slug].astro` |
| `/compare`, `/compare/<a>-vs-<b>` | `compare.astro`, `compare/[matchup].astro` |
| `/tier-list`, `/tier-list/<group>` | `tier-list.astro`, `tier-list/[group].astro` |
| `/rankings`, `/rankings/<category>` | `rankings.astro`, `rankings/[category].astro` |
| `/tournament` | `tournament.astro` |
| `/community` (and `/community/<tab>`) | `community.astro` |
| `/profile` (and `/profile/<username>`) | `profile.astro` |
| `/collection` (and `/collection?u=<username>`) | `collection.astro` |
| `/vote` (`#rank`, `?m=<a>-vs-<b>`, `?ch=<challenge>`) | `vote.astro` |
| `/powerscaling` | `powerscaling.astro` |
| `/login`, `/signup`, `/forgot-password`, `/reset-password` | `AuthScreen.astro` via the matching page |
| `/about`, `/credits`, `/roblox`, `/404` | matching `.astro` page |
| `/privacy`, `/terms` | `privacy.astro`, `terms.astro` on `components/LegalPage.astro`; the privacy policy describes what the code collects, so change it with any new collection, sharing or storage |
| `/teachers` | `teachers.astro`: the printable class kit. Its words are in `data/class-kit.json`, its results come from the battle engine (`lib/class-kit.js`), and `node scripts/teachers/build-class-kit.mjs` redraws the PDFs after either changes |
| `/llms.txt`, `/llms-full.txt`, `/data/*.json` | `.js` endpoints rendered at build time |

`vercel.json` rewrites `/profile/<username>` and `/community/<tab>` to their pages and redirects retired URLs (`/battle`, `/methodology`, `/battlepoints`, `/app`).

### Phones

At 760px and below the page itself scrolls (abs.css, "Phones: the page itself scrolls"): `body.game` takes its natural height, the HUD sticks to the top and the dock to the bottom, `.screen-grid` panels take their natural height and `.scroll` boxes stop scrolling inside themselves (a box that must keep its own scroll carries `.keep-scroll`). Pages add their own phone rules on top (the animal card's height, the Versus call row above the dock). Desktop keeps the one-screen game frame with scrolling panels.

### Animal pages: vote and Size & speed

Under the card, the fan vote (underrated or overrated at its rank, `api/votes.js`). In the Stats tab, Size & speed (`astro/src/lib/body.js`): the measurements the Facts tab trusts, each next to an everyday comparison and its rank among all animals, and a picture of the animal beside a person (a tennis ball or a paper clip for small animals), to scale.

### Animal size comparison

`/animal-size-comparison` and its pages (`astro/src/lib/sizes.js`) put animal photos next to a person at one scale. `data/photo-scale.json` holds the real width and height of what each photo shows; measure it again when a photo changes. `astro/src/lib/line-up.mjs` decides where everybody stands, for the build, for the browser (`scripts/size-stage.js`) and for the picture files that `scripts/images/build-sizes.mjs` draws (`/images/size/`), which the animal pages show too.

### Build-time data
`astro/src/lib/catalog.js` reads `animal_stats.json`, `data/animal-profiles.json` and the image manifests once per build and derives ratings, tiers, ranks, images and matchups for every page. Animal, matchup, tier and ranking pages therefore ship their content as complete HTML; live data (votes, comments, community, accounts) is fetched by client scripts.

### Client scripts
Interactive behaviour lives in `astro/src/scripts/` as plain DOM modules, imported from the pages that need them:

- `site.js` - shared by every screen: HUD menus, quick search (`/data/animals-lite.json`), sound effects, card tilt, signed-in player chip
- `versus.js` - Versus screen: odds, stat duel and the animated fight using `js/battle-engine.js` (the favourite always wins, 50-50 is a draw, the same matchup always plays out the same way; holding the screen or Space fast-forwards it)
- `tournament.js` - bracket play; ranked brackets for signed-in players go through the server-owned bracket API
- `community.js`, `comments.js`, `votes.js`, `world.js` - community hub, comment threads, animal votes, visitor globe
- `auth.js`, `profile.js` - sign-in forms and player profiles
- `vote.js` - the Vote page: deals matchups (every matchup page that is not dead even, classics first) and animals; picks go to the same APIs as Versus calls and the list's arrows (`votes.js`), guests' votes are kept on the device and cast after login (`rememberVote` / `flushPendingVotes` in `votes.js`), and challenges are a friend's picks encoded in the link
- `collection.js` - the card collection binder: a player's cards, the starter pick, the card of the day and buying a card by name; `?u=<name>` shows someone else's, read-only. Without an account the page shows every card in its colours and asks for the first pick before the sign-up (`lib/first-card.mjs` keeps it in the tab, `auth.js` shows it there, and `loadMine()` claims it as the starter). Animals in the Roblox game carry a Roblox mark (and their level there, once collected)
- `roblox-trainer.js` - the trainer card: a linked player's progress in the Roblox game, drawn from `/data/roblox-lite.json` (profiles, public profiles); `roblox.js` runs the /roblox page (its stage, clips and the Roblox account row)
- `sfx.js`, `track.js` - synthesized sound effects (knocks, rustles, whooshes, punches, stomps, chest beats: no music, notes or chimes) and visit analytics
- The collectible cards, loaded only when someone opens a card or shares (dynamic `import()`, so no page carries them up front):
  - `abs-card.js` - draws an animal's card on a canvas: the front (art over its biome and tier shards, power, crest, archetype tag, name plate, card number) and the back (number strip, portrait, stat bars, abilities, the signature move). Every other card feature uses it, so they always match
  - `card-scenes.js` - the share pictures (1080x1350): the card, front and back, and the Versus face-off with the result; and the link previews (1200x630): an animal's card with its stats, a matchup's two cards with the odds, and each section page's title beside a fan, podium or pair of cards (`astro/src/lib/previews.js` lists the sections)
  - `card-reel.js` - the 9:16 videos, drawn frame by frame and recorded with `MediaRecorder` (MP4 where the browser can, WebM otherwise), with their sound effects
  - `reel-audio.js` - the videos' sound effects, synthesized with Web Audio and rendered offline: wind, whooshes, card flips, footsteps, punches, thunder and a roar timed to the animation (flips, stat bars, VS slam, K.O.). **No music anywhere on the site:** no beat, bass, chord, note, chime or bell, here or in `sfx.js`
  - `card-gif.js` - the same videos as looping GIFs (`gifenc`): one palette, and each frame keeps only the pixels that changed
  - `card-viewer.js` - the 3D card on animal pages (`/stats/<animal>#card` opens it): drag to turn, tap or arrow keys to flip, live foil and glare
  - `share-card.js` - the share sheet for animals and matchups: format tabs (picture, video, GIF), the native share sheet with the file attached, Save to Photos on iPhone and iPad, save and copy link
  - `card-styles.js` - adds `styles/cards.css` the first time the viewer or the share sheet opens

The card data for each animal is written into its page at build time (`astro/src/lib/card.js`, a `<script type="application/json" id="abs-card">`); Versus builds cards from `/data/animals-lite.json` (`cardFromIndex`).

The build also draws every card as image files with the same renderer, on a Node canvas (`scripts/images/build-cards.mjs`, `@napi-rs/canvas`): `/images/cards/<slug>.webp` and `<slug>-back.webp` (750x1050), the front in two layers for the 3D card's live foil (`<slug>-base.webp`, `<slug>-top.webp`; the 3D card and the share pictures use these files instead of drawing the card on the phone), a small front for lists (`<slug>-thumb.webp`, 360 wide: the collection binder and the profile), the animal page preview `/images/og/<slug>.jpg`, and a preview for every matchup page, `/images/og/vs/<a>-vs-<b>.jpg` (the Human pages too, and `/images/og/compare.jpg`). They are what link previews, Google and AI assistants show for those pages: `og:image`, the pages' JSON-LD `ImageObject`s, the image sitemap and `llms.txt` all point at them. `cardFiles()` and `matchupPreview()` in `card.js` give each file an address versioned by a hash of what it is drawn from, so a changed card gets a new address (images are cached for a year). Unchanged cards are reused between builds (`.cache/cards/manifest.json`).

### Styles
`astro/src/styles/abs.css` is the design system, imported once by `Base.astro`; Astro bundles it into `/_astro/*.css`. Fonts come from `@fontsource-variable` packages. `astro/src/styles/cards.css` styles the card viewer and the share sheet and ships inside their script (see above).

The surface art in `images/ui/` is rendered by the Python scripts in `scripts/assets/` (`build-ui-textures.py`, `build-ui-scenes.py`, `build-ui-badges.py`, `build-ui-icons.py`); `build-ui-cards.py` renders the full-size card art: the 9-slice metal frames, the tier shards and biome backdrops at card resolution, and the holographic foil tile.

---

## Build & Deploy

`npm run build` runs `scripts/build-production.js`, which Vercel also runs on deploy:

1. reject sensitive exports from the workspace
2. import finished research into `animal_stats.json` / `data/animal-profiles.json`
3. encode responsive image variants
4. ask Roblox whether the game is public yet (`scripts/roblox/game-public.js`, passed to Astro as `ROBLOX_GAME_PUBLIC`: while it is private or in review, `ROBLOX.live` is false and pages say coming soon)
5. `astro build` into `.cache/astro-dist`, then draw the section social cards (`build-og.js`) and the battle cards and page previews (`build-cards.mjs`) from the job lists it writes
6. assemble an allowlisted `dist/` (Astro output, images, public data), write `sitemap.xml` and `version.json`, and check that every page carries the package version

`node scripts/preview-dist.js 4321` serves `dist/` locally with the `vercel.json` redirects and rewrites. `npm run perf:budget` checks the gzip weight of each screen; `npm test` runs the unit and contract tests (tests that inspect pages skip until `dist/` is built).

---

## API Structure

All API endpoints are serverless functions (Vercel) in `/api/`:

| Endpoint | Methods | Description |
|----------|---------|-------------|
| `/api/animals` | GET, POST | Animal CRUD |
| `/api/search` | GET | Animal search |
| `/api/random` | GET | Random animal |
| `/api/rankings` | GET, POST | Power rankings |
| `/api/votes` | GET, POST | Vote handling |
| `/api/comments` | GET, POST | Comments |
| `/api/chat` | GET, POST | Chat messages |
| `/api/community` | GET, POST | Community data |
| `/api/stats` | GET | Site statistics |
| `/api/auth` | POST | Authentication |
| `/api/remind` | GET, POST | Extreme Diff's daily reminder. Answered at Cloudflare, not by the server ([docs/reminders.md](docs/reminders.md)) |

---

### The card collection

Players collect the battle cards, one of each animal. Nothing is random and nothing is sold for money: `lib/collection.js` holds the rules (the roster, prices by tier, the three starters, and the card of the day, which is the home page's Animal of the day), and `lib/rewards.js` makes every change inside the same economy transaction as BattlePoints, with a `RewardClaim` key so each one happens once. Cards are kept in `user.economy.cards` (`{ <slug>: { at, from } }`).

| Way | When | Code |
|-----|------|------|
| Starter | one of three, once | `claimStarter`, `POST /api/auth?action=collect {op:'starter'}` |
| Card of the day | once a UTC day; BattlePoints instead if already collected | `claimDailyCard`, `{op:'daily'}` |
| Calling a fight | the card of the animal backed, right or wrong | `grantCard(..., 'call')` in `api/battles.js` |
| Finishing a ranked tournament | the champion's card | `grantCard(..., 'tournament')` in `api/battles.js` |
| Buying by name | S 500, A 300, B 160, C 100, D 60, F 40 BattlePoints | `buyCard`, `{op:'buy'}` |

`GET /api/auth?action=collection` returns the player's own collection (with the card of the day and the starters left to pick); `&username=` returns anyone's (which cards and how they got them). Profiles include a summary (`collectionSummary`). A new card is stored as a `card_collected` site event.

### Extreme Diff

The daily game at `/extreme-diff`: seven fights dealt from the UTC date, the same for everyone. `astro/src/lib/extreme-diff.mjs` holds the rules (the deal, the fight, the score), `extreme-diff-day.mjs` the day number and the games kept on this device, `scripts/extreme-diff.js` runs the page, and `scripts/extreme-diff-pay.js` the payout on its score screen.

- **What it pays** is `lib/extreme-pay.mjs`, one file for the browser (a guest sees what is waiting) and the server (which pays). The reasons and numbers are in `docs/ECONOMY.md`.
- **Saving a game:** `POST /api/auth?action=extreme { games: [{ day, picks }] }`. `lib/extreme.js` deals those days again and fights the picks with the same rules and the animal list the page got (`dist/data/animals-lite.json`), so the score is the server's own. A pick that could not have been made that day refuses the game. `claimExtreme` in `lib/rewards.js` pays inside the economy transaction, one `RewardClaim` per account and day.
- **Before an account:** finished games stay in the browser (`abs-extreme-diff-<day>`). An account's first save takes all of them for the streak and the history and pays the last seven days; after that only today's and yesterday's. A saved game is marked `saved` on the device, so a second account there can't use it.
- **What is stored:** `user.economy.extreme` holds the streak, the shield, the records, the result of every day, how often each animal has won, and the latest game. Deleting the account deletes it.
- **Undoing it:** in the transaction of an account's first payout, `lib/models/SaveBackup.js` keeps a copy of its level, XP, BattlePoints and `economy` from just before (`savebackups`, one per account, under the account's id). Later payouts are in `rewardclaims`.
- **A place on the site:** `/api/auth?action=world` counts everybody who finished today here, guests too, and says where they stand (`lib/world.js`, words in `astro/src/lib/extreme-world.mjs`, screens in `astro/src/scripts/extreme-diff-world.js`). `POST { day, picks, token }` fights the picks again and counts that person once: an account on all its devices, a guest by a random token the browser makes new each day. Collection `extreme_finishes` holds the day, the score, the time and the account or a hash of the token, and MongoDB deletes each row eight days later. `node scripts/extreme-world.proof.cjs` proves the counting against a real database. When the game opens anywhere else, `WHERE` has to become "on the site".
- **Leagues:** friends who play every day in one table, `/league/<code>` (`lib/leagues.js`, rules in `astro/src/lib/league.mjs`, screens in `astro/src/scripts/extreme-diff-league.js`). One action, `POST /api/auth?action=league`, answers with every table somebody is in and does `start`, `join`, `leave` and `out`. A guest is known by a key that only their browser has, a player by their account; what a guest joined goes over to the account when they log in. Picks are fought again like everywhere else, and the first game of a day stays. Collections `leagues` and `league_members`. Today's table is also the picture a chat app shows for the link, `/league-card/<code>.jpg` (`server/league-card.js`). `node scripts/leagues.proof.cjs` proves it against a real database.
- **Player numbers:** the first 100 people who finish a day with an account get a number for good (`lib/player-numbers.js`). They are one document, a list in the order they finished, and a number is a place in it, so joining it is one atomic step. The list is made the first time anybody asks, from whoever had finished before. `POST extreme` answers with the player's `number`, `world` with the `next` one (what a guest would get) and the number of each of the ten best, and a profile with its own. A deleted account leaves its place empty. The ear tag is `tagHtml()` in `astro/src/scripts/site.js`.
- **The warm-up.** `/extreme-diff#siberian-tiger` is one fight against that animal before today's seven. It doesn't count, and its clock waits for the first letter. After a fight on Versus, somebody who has never played is asked about the animal that won (`scripts/versus-next.js`). Today's and tomorrow's opponents are left out, because the fight ends with the answers. GA4 counts it as `warmup_play`.
- **One streak.** The login run from before Extreme Diff carries into an account's first saved game. One missed day is saved once a week.

### Mystery Fighter

The second daily game at `/mystery-fighter`: one hidden animal a day, found by sending others to fight it. The day changes together with the seven fights.

People get there from the seven fights: the score screen has a tile, and the card on the home page (`scripts/extreme-diff-today.js`) leads to it once today's fights are done and nothing waits to be claimed. After the first animal sent there the card shows the score again.

- **Who hides:** `data/mystery-fighters.json`, `{ first, order }`. `first` is the day number of No. 1. A day that has been must never change, so new animals go to the end of `order`. The order keeps two days in a row from being alike and stays away from the Animal of the day.
- **What a try tells:** `astro/src/lib/mystery.mjs` compares weight, kind, home and food. Homes and food are in `data/animal-clues.json`, one line for every animal of the site: a new animal needs one too (`test/mystery-fighter.test.js` says so).
- **The page:** `MysteryFighter.astro` and `scripts/mystery-fighter.js`, with the arena and the box to type in of You vs. your chat. Two games on one page: today's, and one a friend hid (`#hidden-<code>`, the name mixed up so nobody reads it off the link).
- **Without a daily limit:** `/mystery-fighter/unlimited` is the same component with `endless`: one animal after the other until one gets away. `runOf(code)` puts them in the same order on every device, and `#run-<code>-<found>` is a friend's run. The run (`abs-mystery-run`) and the best one (`abs-mystery-best`) stay in the browser and pay nothing.
- **Saving a game:** `POST /api/auth?action=mystery { games: [{ day, tries }] }`. `lib/mystery.js` looks up who was hiding and refuses what couldn't have been played; `claimMystery` in `lib/rewards.js` pays each day once and keeps it in `user.economy.mystery`. Before an account the games stay in the browser (`abs-mystery-<day>`).
- **Checked by** `test/mystery-fighter.test.js`, `scripts/mystery-fighter.test.js` in a browser, and `scripts/mystery-fighter.proof.cjs` with a real account in a MongoDB on your own computer.

### Rare Spawn (`/rare-spawn`)

- **The game:** seven questions a day, the same for everybody (`data/rare-days.json`, days that have been out never change). `astro/src/lib/rare.mjs` has the questions, the kinds and the judge, `astro/src/lib/rare-day.mjs` the day, what a browser keeps (`abs-rare-<day>`) and what a day pays, `astro/src/scripts/rare-spawn.js` runs the page.
- **The names:** `data/rare/names/<first two letters>.json`, about 64,000 animals with their look-ups on English Wikipedia in one month. The points come from those look-ups. The browser asks for the file as soon as somebody types, so a word is judged without the server.
- **Saving a game:** `POST /api/auth?action=rare { games: [{ day, typed }] }`. `lib/rare.js` judges every answer again and works the score out itself; `claimRare` in `lib/rewards.js` pays each day once and keeps it in `user.economy.rare`. The panel is `scripts/day-pay.js`, which Mystery Fighter uses too.
- **Friends' leagues** are the ones of Extreme Diff (`lib/leagues.js`) with a second table: `kind: 'rare'` in the request, `rare` in a member's row. `/rare-spawn/<code>` is the link, `/league/<code>` opens the same league in Extreme Diff.
- **Without a daily limit:** `/rare-spawn/unlimited` is the same component with `endless`. A round has a code of five letters (`astro/src/lib/again.mjs`), `roundOf(code)` deals the same seven questions for it on every device, and the link `#beat-<points>-<code>` brings a friend there. Only the first 420 days of the plan take part, so a longer plan changes no old link. It pays nothing.
- **For a stream:** `/rare-spawn/chat` (`components/RareChat.astro`, `scripts/rare-chat.js`, rules in `lib/rare-chat.mjs`). A whole chat gets one question at a time, an animal belongs to whoever says it first, and the rarest one takes the round. Answers come from Twitch chat, from phones in a room (`docs/rooms.md`, `scripts/join-rare.js`), or from another program that has the page open: `window.rareChat(name, words)`, one call for each line somebody wrote. `?auto` plays by itself, one question after the other (`&seconds=`), and keeps an upright picture clear of what a phone covers. Twitch only sends people back to `/vs-chat`, which passes on whoever came from here. It pays nothing.
- **Way Too Close** (`/guess-the-animal`, `components/ZoomGame.astro`, `scripts/zoom.js`, rules in `lib/zoom.mjs`): guess the animal from a zoomed in photo. `data/zoom.json` has the photos in the order they came in, and every photo has six files, `images/zoom/<id>/1.webp` (closest) to `6.webp`: the same picture, each `r` times wider than the one before around the point `x, y`, so the camera can move back without a jump. `share.jpg` is what a chat shows for `/guess-the-animal/<id>`, a page that stays out of search. The id is the animal's name mixed up (`again.mjs`). **A code of five letters deals from the first `DEALT` photos: new ones go to the end and need a longer code.** It pays nothing. The photos are the ones from `data/image-credits.json`, cut on GitHub's machine from the originals.
- **"2 of 3 done today":** `components/DailyThree.astro` stands under the score of Extreme Diff, Mystery Fighter and Rare Spawn and leads to the ones that are still open. `lib/daily-three.mjs` reads what each game keeps on the device; `test/daily-three.test.js` fails when a game starts to keep it differently.

### Animals I could beat in a fight

`/animals-i-could-beat-in-a-fight` (short: `/beat`, which is on the picture people send, and `/could-you-beat`): 20 animals walk in one after the other, at their real size next to the word YOU, which is as tall as a person. You tap a tier, from "Easy" to "No chance", and the five buttons fill up into your tier list. Then the numbers go through it: how many of 100 fights an average adult man wins against each of them, and one percentage about you.

- **The lists and the rules:** `astro/src/lib/beat.mjs`, five fixed lists of 20 with what each animal says. **A list that was released never changes**: links and pictures carry its number and 20 digits (`#1-0312…`), and `test/beat-animals.test.js` holds a fingerprint of each. New lists go to the end.
- **The numbers:** `humansWin` in `astro/src/lib/human.js`, the same Human as on the Versus page. They are worked out at build time (`lib/beat-animals.js`): the first list is in the page, the others are in `/data/beat-lists.json`. "Delusional" is how many tiers too high somebody went, of all they could have; "too humble" the same downwards. Red and blue only mark picks somebody would argue about (`off` in `judge`).
- **What others said:** YouGov's poll of April 2021 for the 15 animals they asked about (`POLL`), and for the rest everybody here, once 50 people finished that list (`ENOUGH` in `scripts/beat-animals.js`). `POST /api/auth?action=beat-count { id, picks }` adds a finished list to the sums in `beat_counts` (`lib/beat.js`), without anything about who it was.
- **The picture to send:** `scripts/beat-picture.js` draws 1080 × 1350 in the browser. The person is only ever a word, nobody is drawn. `images/games/beat-animals/preview.jpg`, the picture under a link, is the game itself at 1200 × 630 without the site's bars.
- **Saving a list:** `POST /api/auth?action=beat { lists: [{ id, picks }] }`, paid like a bracket (`scripts/bracket-pay.js`, `claimRound` in `lib/rewards.js`) and kept in `user.economy.beat`. Before an account the lists stay in the browser (`abs:beat`).
- **Checked by** `test/beat-animals.test.js`, `scripts/beat-animals.test.js` in a browser, and `scripts/beat-animals.proof.cjs` with real accounts in a MongoDB on your own computer.


### Animal wheel and random animals

`/animal-wheel` spins a wheel with real photos and picks an animal: its photo, its weight, three facts and one thing to do with it ("Who beats it in a fight?" opens Extreme Diff with that animal, where only a close win counts). `/random-animal-generator` (also by kind) and `/random-animal-facts` pick from the same list without a wheel.

- **Both are tools that pick, not games.** Nothing can be won, nothing is counted or paid, and no word on them comes from a game of chance (`test/animal-wheel.test.js`). What comes after the pick is a question somebody can be good at.
- **The list:** `astro/src/lib/random-animals.js` says who is in it and which kind they are, `/data/random-animals.json` and `/data/more-facts.json` carry it to the page.
- **The wheel:** the rules are in `astro/src/lib/wheel.mjs`. Twelve animals stand on it at a time. While it is fast, twelve others take their places at the bottom, so every spin is open to all of them, each as likely as the next, and nobody comes back before the others had a turn. Somebody's own wheel (2 to 24 animals) stays in the browser (`abs:wheel`) and travels in the link: `#own=african-lion,orca`. `#sea` opens a kind.
- **Links:** `components/MoreToDo.astro` stands under the animal, matchup, ranking and tier list pages and leads to each tool by the words people look for. A new tool belongs in its list.
- **The picture under a link**, `images/games/animal-wheel/preview.jpg`, is the wheel itself at 1200 × 630 without the site's bars.
- **Checked by** `test/animal-wheel.test.js`, `test/random-animals.test.js`, and `scripts/animal-wheel.test.js` and `scripts/random-animal.test.js` in a browser.

### Animal tier list maker

"Make your own" on `/tier-list` (`#make`, and `#make-cutest` for one question): animals come one after the other, a tap on a tier puts them there, a finger or a mouse can carry them, and the end is a list with a picture and a link to send. It is part of the tier list page and not a page of its own, so the page people already find can do both.

- **The rules:** `astro/src/lib/my-tiers.mjs` has the four questions with twenty animals each, and the link: `#mine-cutest-<S>.<A>.<B>.<C>.<D>.<F>`, three letters and digits per animal, made from its address (`code`). **They stand in links people have sent**, so `code` and the addresses of animals never change (`test/tier-maker.test.js`). There is no text of anybody's in a link, only animals.
- **The page:** `components/TierMaker.astro`, `scripts/tier-maker.js` (comes only when somebody opens it), `scripts/tier-picture.js` (1080 × 1350, drawn in the browser). A list stays in the browser (`abs:my-tiers`), one per question. Nothing is sent to the server and nothing is paid: anybody can make a list of anything, so there is nothing to check.
- **At the end:** only "the strongest" is held against our own ranking, which stands on the same page. Somebody who came with a friend's link sees where the two disagree. The animal on top leads to Extreme Diff.
- **Checked by** `test/tier-maker.test.js` and `scripts/tier-maker.test.js` in a browser.

### Animal Bracket

`/animal-bracket`: a quiz with 16 animals. First you say who's stronger in all 15 fights, then they happen round by round. No day and no clock, so it works for friends, a class and paper.

- **The brackets:** `data/animal-brackets.json`, a numbered list that `scripts/brackets/make.mjs` draws from the themes in `scripts/brackets/themes.mjs`. **A bracket that was released never changes**, because people have it on paper and in their chats: new ones go to the end (`test/animal-bracket.test.js` holds a fingerprint of the first 61). The script looks for brackets without a draw where "the heavier one wins" and "the meat eater wins" are both right only about 9 times out of 15.
- **Changing an animal's numbers or the fight rules can change who wins a bracket.** Printed results would be wrong then. Look at `scripts/brackets/make.mjs` before doing that.
- **Links:** `#7` is bracket 7 for everybody. `#7-2f0a` also carries a friend's 15 answers, one bit each, and the end says who knew more. Nobody sees them before.
- **The page:** `AnimalBracket.astro` and `scripts/animal-bracket.js` with the arena of the seven fights. Every question shows the weight and size of both animals (`factsOf`), and every fight says why it ended like that (`whyOf`, the one or two things that counted most in `js/battle-engine.js`). After each round it stops, so a class can continue the next day (`abs-bracket-<number>` in the browser). "Just watch the fights" needs no answers.
- **Paper:** `BracketPaper.astro` is in the page all the time and is the only thing a browser prints: one page, words only. The buttons fill in either nothing or the answers.
- **Saving:** `POST /api/auth?action=bracket { brackets: [{ id, picks }] }`. `claimBracket` in `lib/rewards.js` pays the first one of a day, the same whatever the answers are (docs/ECONOMY.md says why), and keeps `{ last, done }` in `user.economy.bracket`.
- **Checked by** `test/animal-bracket.test.js`, `scripts/animal-bracket.test.js` in a browser, and `scripts/animal-bracket.proof.cjs` with real accounts in a MongoDB on your own computer.

### Deleting an account

`POST /api/auth?action=delete-account` (`{ password }`, or `{ confirm: <username> }` for an account without a password; the owner's account is refused) runs `lib/account-deletion.js`: the player's comments and chat messages with the replies under them, their votes on other posts, animal votes, fight-call ballots (the matchup totals keep them as anonymous counts), XP and reward claims, the copy of their save, [Extreme Diff rounds](docs/extreme-record.md) (`extreme_rounds`, by `u`), tournament entries, presence and their `SiteActivity` rows, then the user. The account goes last, so a failed run can be repeated. When something new is stored per user, add it there and to /privacy.

### The Roblox link

Progress flows from the game to the site, read only (Roblox only allows in-game rewards for off-platform things as public promos, so nothing flows back):

- `data/roblox-game-data.json` is exported from the game's own modules (`tools/export-site-data.luau` in the game repo, run with Lune) and copied here by `scripts/roblox/import-game-data.js`: every game animal's rarity, island, family and moves, the islands and bosses, trophies, trainer and trophy level tables, looks, codes, and the game's weekly schedule and timed events. Pages use it at build time (animal pages' "In the Roblox game" strip, the binder's Roblox marks, the /roblox codes) and the browser gets a trimmed copy at `/data/roblox-lite.json`.
- `data/roblox-matchups.json` is the `matchups` part of the same export, copied by `scripts/roblox/import-matchups.js`. It
  holds the ids a matchup link may name, the game's famous pairs and its daily rule.
  - `astro/src/lib/matchup-link.js` holds the link format and the rule, shared by the pages, the client scripts and the
    tests.
  - `components/RobloxMatchup.astro` is the **Play this matchup in Roblox** button. It is on the Who Would Win screens
    (`VsScreen`), and the home's **Today's matchup** tile, the game's pair of the day, carries it too.
  - `scripts/roblox-matchup.js` keeps the button right when the animals change, and loads the ids only then.
- `lib/roblox-save.js` reads a linked player's save (`ABS_Players_v2`, entry `u<robloxUserId>`, through Open Cloud) and turns it into a trainer card (`parseSave`): trainer level, animals with level and stars, team, islands (seal, boss, Showdown medal, LEGEND tier), trophies and trophy level, Weekly Cup, Sky Trail, Photo Safari, and whether they are in a server now. Public profiles get it without the wallet (`publicSnapshot`).
- `lib/roblox-sync.js` (`syncPlayer`) refreshes it when it is older than a minute (your own pages) or 30 minutes (someone else's), keeps it on the user (`robloxGame`), and calls `syncGameCards` in `lib/rewards.js`, which adds each game animal to the collection (`from: 'roblox'`) in the economy transaction and posts one `roblox_cards` event.
- `lib/roblox-game.js` reads the game's public numbers and leaderboards (`GET /api/community?action=roblox`); `live` needs both `status: "live"` and a game Roblox shows to everyone (`isPublished`: a private or in-review game comes back as placeholders), so /roblox switches to live by itself at launch.
- API: `GET /api/auth?action=roblox-player` (yours, `&sync=1` to read now), `POST ?action=roblox-settings { showPublic }` (whether your public profile names your Roblox account; its progress shows either way), the collection (`roblox: { levels, added }`) and public profile (`roblox: { game, account }`) responses. The owner's Events > Settings shows whether saves can be read (`checkAccess`).

## Data Flow

At 09:17 UTC a private Cloudflare Worker wakes the server and saves its encrypted MongoDB stream in SQLite. Only the owner's offline key can open a copy. The site exposes a small status at `/api/backup` and signed downloads. See [backup and recovery](docs/backup.md) for the retention rules, restore drill and key changes.

```
┌──────────────────────────────────────────────────────────┐
│                 BUILD (npm run build)                     │
│  animal_stats.json ─┐                                     │
│  data/*.json ───────┼─▶ astro/src/lib ─▶ static HTML      │
│  js/battle-engine ──┘                    (dist/)          │
└──────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────┐
│                  BROWSER                                  │
│  Static page ─▶ astro/src/scripts (site.js, versus.js,    │
│                 community.js, profile.js, ...)            │
└──────────────────────────────────────────────────────────┘
                              │ fetch
                              ▼
┌──────────────────────────────────────────────────────────┐
│                     API Layer                             │
│  /api/animals  /api/rankings  /api/community  /api/auth  │
└──────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────┐
│                    MongoDB Atlas                          │
│  Collections: animals, votes, comments, users, chat...   │
└──────────────────────────────────────────────────────────┘
```

---

## Adding New Features

### Adding a New Page
1. Create `astro/src/pages/newpage.astro` and wrap it in `Base.astro` (title, description, `path`)
2. Put interactive behaviour in `astro/src/scripts/newpage.js` and import it from the page's `<script>`
3. Add styles to `astro/src/styles/abs.css`
4. Add a menu entry in `Base.astro` if it belongs in the HUD, and a screen to `scripts/performance/check-route-budgets.js`

### Adding API Endpoint
1. Create file in `/api/newfeature.js`
2. Export handler function
3. Use lib functions for DB access

---

## Development Guidelines

### JavaScript
- Client scripts are ES modules; keep them framework-free
- Escape every piece of user text before inserting it into the DOM
- Use `async/await` for API calls
- `npm run lint` covers `api/`, `lib/`, `js/` and `astro/src/`

### CSS
- Use the design tokens and components already in `abs.css`
- Respect `prefers-reduced-motion`

### API
- Always validate input
- Use try/catch for all DB operations
- Return consistent JSON structure
- Log errors for debugging
