# Cloudflare edge: pages and pictures on Cloudflare, the backend on Render

## Why

The site runs from one free Render service (see `standalone-host.md`). That has three
problems:

- Render's free workspace allows 5 GB of outbound traffic a month and stops free
  services for the rest of the month when it runs out. The site used 0.4 GB in its
  first two days there, which is about 6 GB over a 31-day month.
- A free service is stopped after 15 minutes without a request and takes about a
  minute to start. The whole site waits for that minute.
- While the service is stopped, Render answers `/robots.txt` itself with "disallow
  all" (Render docs, "Deploy for Free"). A search engine that asks then is told to stay
  out of the whole site.

Cloudflare serves the built site. Render answers the API, makes share pictures
and can send the built 404 page for missing API routes and unknown matchups.

## What runs where

| Request | Answered by |
|---|---|
| A built page, script, style, `robots.txt`, `sitemap.xml`, `version.json` | Cloudflare, from the uploaded `dist/`. The Worker does not run. Free and not counted. |
| `/images/*` | The `abs-pictures` Route precedes the `abs-site` Custom Domain. Files are served free from `dist-pictures/images/` with the same headers plus `x-abs-pictures: 1`. |
| `/api/fight` | The Worker itself, with one line of text for a stream's chat bot (`edge/chat-fight.mjs`), in English or with `?lang=de` and so on in one of the eight other languages. It keeps nothing. |
| `/api/extreme-diff.ics` | The Worker itself, with a calendar file for “Remind me every day” (`astro/src/lib/reminder.mjs`): one entry a day, at the time in the address. Only that time and the language come from the address, never any words. |
| `/api/*`, `/healthz`, a `/compare/<a>-vs-<b>` with no built page, the retired activity address | The Worker passes it to the backend unchanged and returns the backend's answer unchanged (status, cookies, redirects). |
| `vercel.json` redirects (`/battle`, `/methodology`, ...), an address ending in `.html` or `/` | The Worker redirects, with the same status codes as `server/standalone.js`. |
| `/profile/<name>`, `/community/<tab>` | The Worker serves the built `profile` or `community` page. |
| Streamed video and sound under `/images/` | Either Worker redirects directly to the picture host (GitHub Pages) for Range support. Whole clips under `lion/` and `roblox-games/` stay on Cloudflare. |
| An animal photo under an address of before (`/images/animals/v/…` with an old hash) | The Worker redirects to today's photo of the same animal, so a page that somebody kept still has its pictures. |
| Anything else | The site's 404 page, status 404, never cached. |
| `www.animalbattlestats.com` | Unchanged: a DNS record to Render, which redirects to the bare domain. Do not attach `www` to the Worker: Cloudflare would serve the built files there without the redirect. |

One file holds the routing rules for both hosts: `vercel.json`, compiled by
`server/routes.js`. The Worker imports it (`edge/routing.cjs`), so the two cannot drift.

Because the pictures now come from the build itself, battle cards and link previews
always match the release. The "Pictures after a release" step in `standalone-host.md`
is only still needed for the trailers.

## Files

| File | What it is |
|---|---|
| `edge/worker.mjs` | The Worker. |
| `edge/party.mjs` | A second Worker, `abs-party`: our own counter behind `/api/tally` (`docs/tally.md`). |
| `edge/wrangler.jsonc` | Site settings. No routes or permanent pictures binding. |
| `edge/pictures.mjs`, `edge/pictures.wrangler.jsonc` | The pictures Route. A miss goes to the site with `x-abs-picture: miss` to prevent a loop. A failed fetch returns an uncached 503. |
| `edge/routing.cjs`, `edge/media.cjs` | The `vercel.json` rules, and which files go to the picture host. |
| `scripts/edge/prepare-assets.js` | Run after `npm run build`. Writes `dist/_headers` (the `vercel.json` header rules for files Cloudflare serves itself), `dist/_redirects` (the short addresses of `vercel.json`, which Cloudflare follows itself, so they cost no request) and `dist/.assetsignore`, and stops if the site is over the free plan's limits (20,000 files, 25 MB a file). |
| `scripts/render/server-part.js`, `scripts/render/select-server.js` | Fingerprint the packaged server and choose whether to publish it. |
| `scripts/edge/wait-for-backend.js` | Checks the exact Render build selected for the pages. |
| `scripts/edge/check-edge.js` | About 30 read-only checks of a running edge: `node scripts/edge/check-edge.js --url <address> [--commit <sha>]`. |
| `test/edge-worker.test.js`, `test/edge-assets.test.js` | Unit tests, and one test that runs the Worker code against the real `server/standalone.js`. |

## How the backend knows the visitor

Every API call reaches Render from Cloudflare's Worker address, not from the visitor.
Rate limits, the visitor hash and the stored location need the visitor. So the Worker
sends `x-abs-client-ip`, `x-abs-client-country`, `x-abs-client-region` and
`x-abs-client-city` together with `x-abs-edge-secret`, and `server/standalone.js`
believes them only when that secret equals its own `ABS_EDGE_SECRET` (32 characters or
more, compared in constant time). Any `x-abs-*` header a visitor sends is dropped by the
Worker and by the backend. Behind the edge the app is also told the site's own host
name, and the rules for the `onrender.com` and `www` hosts do not apply.

`/healthz?edge=1` shows what the backend accepted: `{"edge":true,"host":...,
"clientAddress":...,"country":...}` through a Worker with the right secret,
`{"edge":false}` for anyone else.

The city and region come back with this (Vercel sent them, Render alone does not). The
privacy page already says they are stored when the host provides them.

## Deploys

`.github/workflows/abs-render-deploy.yml` compares the packaged server with
`server-part.json` on `render-deploy`. If the files match and Render confirms
that exact build, only the pages move. Otherwise the job publishes the bundle
and waits up to 12 minutes for Render before uploading pages. Without the edge
settings, every release still publishes the whole site to Render.

To force a move, select **Run workflow** and check **move_server** for a site release.
The job summary gives the reason for the choice. Compare [the running backend](https://animalbattlestats.com/healthz?build=1)
with [the live pages](https://animalbattlestats.com/version.json). Their commits and versions can differ.

### Pictures and rollback

1. Package Render first. `prepare-pictures.js --dist dist --out dist-pictures`
   links or copies the served images into an empty output folder. The live
   `/images/pictures.json` lists current names and retirement dates. Keep removed
   files for 30 days, newest first, while space allows. An unreadable list
   or unavailable old file is skipped.
2. Upload `abs-pictures` unless the marked live list matches the fingerprint
   of files, history and serving rules. `check-pictures.js` allows two minutes
   for the list, ten pictures (marker, type, bytes and cache) and the site's
   revalidated 404. Direct probes disable the site's fallback.
3. `data/pictures.json` sets `alone`. False keeps the site's copies and lets
   a failed trial continue with the original site settings; the failed Worker is
   removed at once, because its Route would stand in front of the site's own
   pictures. True uses `--take`: a failure rolls the pictures Worker back to its
   last version and stops the release before Render or the site moves. After a
   successful check, `site-config.js` adds `PICTURES` only in the runner's
   temporary settings. Site misses can then reach pictures on `workers.dev`
   or without the Route. An older site can still serve its own copies on
   Route misses. Leave the Route in place for a site rollback.
4. `keep-pieces.js` copies the selected Render build's `/_astro/` files from its
   bundle. These stay current until Render moves, then get the same three days
   as other retired pieces. Optional history comes from the live site's
   `/pieces.json` and uses only the space left under the 20,000-file limit.
5. `node scripts/edge/prepare-assets.js --dist dist`
6. `npx wrangler@4.172.1 deploy --config "$settings" --secrets-file <file>`. The
   file holds `ABS_EDGE_SECRET` and is written from the GitHub secret for that one step.
7. `node scripts/edge/check-edge.js` against the `workers.dev` address with
   `--pictures-alone` when the site no longer has copies. A failed check
   fails the run. (By then the new version is already uploaded; roll back with
   `npx wrangler rollback` or by releasing a fix.)

### Where Render uses the build

Paths below are relative to `dist/`. The Worker forwards API and card paths
and rewrites to API handlers (`edge/worker.mjs:275,313`). In this table, server
line numbers refer to `server/standalone.js`.

| Request | Build files and code |
|---|---|
| Unknown `/api/*`, unmatched server paths, rejected direct `/api/backup-stream` | `404.html` (server 587–592, 634–635, 774 and `lib/backup.js:145`). The Worker blocks the stream path itself. |
| `/compare/:matchup` without an edge file, `/api/search?matchup=…` | `data/matchup-pages.json` for redirects and `404.html` on a miss (`api/search.js:16`, `lib/matchup-redirect.js:128,141,167–171`). Server 744–761 checks for a built file before rewriting, so the fingerprint also covers `compare/*` and the retired activity path. |
| `/api/auth` game scoring and records | `data/animals-lite.json` (`api/auth.js:57–61`, `lib/extreme.js:15–24`). |
| `/matchup-card/*`, `/player-card/*`, `/score-card/*`, `/round-card/*`, `/league-card/*`, `/take-card/*` | `data/animals-lite.json`, roster cutouts and artwork from `images/` (server 456, 501–532, `scripts/render/package-render.js:124–129`, `server/matchup-card.js:27`, `server/player-card.js:85–86`, `server/league-card.js:26`). |
| Direct Render host only, `/vs` and `/clip-quiz` | `compare.html` with the roster and `clip-quiz.html` (server 462–473, 752–758). The Worker uses its own files for these and the player links (`edge/worker.mjs:162–185,276–287`). |
| Direct `/profile/:name`, `/beat/:name`, `/score/:score`, `/take/:animal`, `/league/:code`, `/rare-spawn/:code`, `/community/:tab`, `/vip/for/:name` | `profile.html`, `extreme-diff.html` for beat, score, take and league, `rare-spawn.html`, `community.html`, `vip.html` (`vercel.json:9,31–48`, `server/player-links.js:25`, server 744–771). |
| Direct `/`, clean URLs and static paths | `index.html`, `<path>.html`, `<path>/index.html` or the requested packaged asset, including `version.json`, `_astro/*` and compressed variants (server 428–444, 537–585, 740–761). Public `/images/*` redirects to the media host. |

## One-time owner setup (owner approval required for every step)

Renew the domain first. A nameserver change on a domain that then expires helps nobody.

1. **Cloudflare account.** Sign up at cloudflare.com (free, no card). Add the site
   `animalbattlestats.com`, plan Free.
2. **Review the DNS records Cloudflare found** against Namecheap > Domain List > Manage >
   Advanced DNS, line by line. Its scan can miss records. Known on 2026-12-10 from public
   DNS (Namecheap may hold more):

   | Name | Type | Value | Proxy |
   |---|---|---|---|
   | `@` | A | `216.24.57.1` | DNS only |
   | `www` | CNAME | `animal-battle-stats.onrender.com` | DNS only |
   | `rsend.send` | CNAME | `rsend.forge.rmta.net` | DNS only |
   | `send.send` | CNAME | `send.forge.rmta.net` | DNS only |
   | `@` | TXT | `google-site-verification=...` (keeps Search Console) | |
   | `@` | MX, TXT | Namecheap email forwarding (5 MX, one SPF) | see step 4 |

   Set `@` and `www` to **DNS only** (grey cloud), so nothing changes for visitors when
   the nameservers switch. DNSSEC is off for this domain (no DS record), so there is
   nothing to turn off first.
3. **Onboarding questions.** Do not block AI crawlers (the site publishes `llms.txt`).
   Leave "Bot Fight Mode" off: it challenges automated callers, and link previews and
   anything that calls the site's API from a server are automated.
   Leave Email Obfuscation and Rocket Loader off, and do not let Cloudflare manage
   `robots.txt`: pages must arrive as built.
4. **Email.** Namecheap documents its free email forwarding only for domains on its own
   nameservers. Before switching, write down the forwarding list (Namecheap > Domain List
   > Manage > Domain tab > Redirect Email). After the switch, turn on Cloudflare Email
   Routing (free) with the same addresses. It will not turn on while the five `eforward`
   MX records exist, so delete them and the old SPF record when it says so, then click
   the link Cloudflare emails to each destination address. Mail sent during the gap is
   retried by the sender.
5. **Switch the nameservers** at Namecheap (Domain > Nameservers > Custom DNS) to the two
   Cloudflare gives. Cloudflare emails when the domain is active (minutes to a day). The
   site keeps running on Render the whole time.
6. **The shared secret.** This PowerShell line puts a new random secret on the clipboard
   without showing it:
   `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); (($b | ForEach-Object { $_.ToString('x2') }) -join '') | Set-Clipboard`
   Paste it in two places and nowhere else: Render > animal-battle-stats > Environment >
   `ABS_EDGE_SECRET`, and GitHub > the repository > Settings > Secrets and variables >
   Actions > `ABS_EDGE_SECRET`.
7. **The deploy token.** Open Cloudflare > Workers & Pages once first: a new account is
   asked to pick its `workers.dev` name there, and a deploy cannot do that for it (the
   name shows in the test address, so pick a neutral one). Then Cloudflare > My Profile >
   API Tokens > Create Token > template "Edit Cloudflare Workers". Paste it into the GitHub secret `CLOUDFLARE_API_TOKEN`, and
   the account id (Workers & Pages overview, right column) into `CLOUDFLARE_ACCOUNT_ID`.
8. **Release.** Merge this branch into the release branch (`claude/abs-render-host`) and
   push. The workflow deploys
   the Worker to `https://abs-site.<account>.workers.dev` and checks it. That address is
   marked `noindex`. The live site is still untouched. Sign-in and votes are refused on
   that test address, because the backend only accepts them from the site's own address;
   pages, pictures and reading data work.

## Going live, and going back

Going live is one action, by hand, after the `workers.dev` checks pass and Cloudflare
shows the domain's certificate as active:

- Cloudflare > Workers & Pages > `abs-site` > Settings > Domains & Routes > Add > Custom
  domain > `animalbattlestats.com`. If Cloudflare says a record already exists for that
  name, let it replace the `@` A record (or delete that record first).
- Then: `node scripts/edge/check-edge.js --url https://animalbattlestats.com`

Going back takes a minute: remove that custom domain and add `@ A 216.24.57.1` (DNS
only) again. Render still serves the whole site, because the bundle keeps every page.
If months have passed, Render may need a few minutes to renew its certificate for the
domain.

## Free plan limits

| Limit | Today | When it is hit |
|---|---|---|
| Static file requests | unlimited, not counted | |
| Worker requests: 100,000 a day, for the whole account | A first visit with one daily round made 19 on January 1, 2027. What a page asks around the same moment now goes out as one request ([below](#one-request-instead-of-many)), so it makes about 5, and a look at one page 2. The Discord version (`discord/`) will add about 20 for each of its players. | Cloudflare error 1027 for API calls until midnight UTC. Pages and pictures keep working. |
| Durable Objects: 5 million rows looked at a day, for the whole account | A reading of our counter looks at the running hour, 30 to 130 rows, and mostly at none. Until January 1, 2027 each one looked at the whole table, 4,000 rows (`docs/tally.md`). | No room and no counter starts until midnight UTC. |
| 20,000 static files per Worker, 25 MiB each | Each release reserves 200 slots per Worker, including the lists in the 19,800 count. | Current files must fit before optional history. |
| Worker CPU 10 ms a request | routing only, the body is passed through | |
| Render: 5 GB a month | drops to API answers only | |
| Render: 750 instance hours a month | one service awake all month is 744 | Render stops free services until the next month. |


### When the day's share is used up

Cloudflare answers everything that needs the Worker with its own page, 429 and "Error 1027", until midnight UTC. Files it serves itself go on.
It happened first on January 1, 2027 at 11:31 PM Central, when two films brought over 25,000 visits from Japan in one evening.

The pages then ask Render at its own address (`go` in `astro/src/scripts/together.js`). `server/standalone.js` lets only our own origin do that and
says which headers may be sent and read. Render can't see this site's cookie at that address, so:

- Whoever signs up or logs in gets a key (`abs:key` on the device), and sends it with every call.
- The first page after the Worker is back sends the key to `action=me`, gets the cookie for it and forgets the key.
- An account from before has only its cookie. It isn't asked there, so nobody looks logged out, and its rounds wait on the device.
- Counters, rooms, reminders and `/live` are the Worker's own and stay off. So does signing in with Google or Roblox.

Proof with a real database and a real browser: `scripts/past-the-worker.proof.cjs`.

## One request instead of many

Cloudflare counts what reaches the Worker. What the Worker itself asks, here Render and the other Workers, [isn't counted again](https://developers.cloudflare.com/workers/platform/pricing/#service-bindings).
So a page's calls around the same moment go out together as `POST /api/together`:

| File | What it does |
|---|---|
| `astro/src/lib/together.mjs` | Which calls may go along, and whether somebody waits for their answer. `TOGETHER = false` and every page asks for each thing by itself again, as before |
| `astro/src/scripts/together.js` | In the head of every page, before all other scripts. Who somebody is goes out after 40 ms, other questions after 150 ms, counts after 90 seconds at most, or with the next question, or when somebody leaves. Somebody's very first page here waits 400 ms if it's Extreme Diff, so that the game's own question goes along. A whole visit with one round is three requests, four when it takes longer than a minute and a half |
| `edge/together.mjs` | Takes it apart. Every call goes the way it would have gone alone: same visitor, same cookie, same limits. The answers come back one line each, as soon as each is there |

Saving a round, signing up, logging in and out and everything that isn't named there goes out alone. If the Worker doesn't know the address,
the page asks for each thing by itself. Fifty calls of its own are the most one request of the Worker may make, and a page sends 24 at most.
Tests: `test/together.test.js`, `scripts/together.test.js` (a whole visit in a browser), `scripts/together-address.test.js` (on the running Workers).
On the live site, without leaving anything behind: `SITE=https://animalbattlestats.com node --test scripts/together-address.test.js`.

## Keeping the backend awake (off)

With the edge, a stopped backend no longer delays pages or breaks `robots.txt`; only
sign-in, votes and comments wait about a minute after a quiet spell. To remove that
too, uncomment `"triggers"` in `edge/wrangler.jsonc`: the Worker then asks the backend
for `/healthz` every 10 minutes. That uses 744 of the workspace's 750 free hours in a
31-day month, so it is only safe while no other free service in the same Render
workspace is running. Owner's decision.

Looked at on December 27, 2026: since December 22 the visits alone keep the backend
awake, day and night (two wake-ups in five days), so the trigger stays off. The limit is
the other way round now: a month awake is 744 hours, and every backend release runs two copies
for a moment. dashboard.render.com/billing shows the hours used.

## Run it on this machine

```sh
npm run build
node scripts/edge/prepare-assets.js
# terminal 1: the backend, with a throwaway secret of 32+ characters
PORT=4518 ABS_STATIC_DIR=dist ABS_EDGE_SECRET=<throwaway> ABS_CANONICAL_HOST=animalbattlestats.com \
  ABS_MEDIA_ORIGIN= MONGODB_URI=mongodb://127.0.0.1:1/x JWT_SECRET=<32+ characters> node server/standalone.js
# terminal 2: Cloudflare's local runtime; edge/.dev.vars holds ABS_EDGE_SECRET=<the same throwaway>
npx wrangler@4.172.1 dev --config edge/wrangler.jsonc --port 8787 --var ABS_ORIGIN:http://127.0.0.1:4518
# terminal 3
node scripts/edge/check-edge.js --url http://127.0.0.1:8787 --no-backend-data
```

`edge/.dev.vars` and `.wrangler/` are ignored by Git.

## Checked, and not checked (2026-12-10)

Checked in Cloudflare's local runtime (wrangler 4.172.1) against a local copy of the
backend: the 29 checks of `check-edge.js` that apply to a local run; the same answers for POST bodies, oversized
bodies, malformed JSON and preflight requests straight to the backend and through the
Worker; forged `x-abs-*` headers dropped; a home page and a matchup page load in a
browser with no console errors; `wrangler deploy --dry-run` accepts the settings.

Found by running it, not by reading: with `not_found_handling: "404-page"` Cloudflare
answers every unknown address itself and the Worker never runs, so it must be `"none"`.
Cloudflare's own `.html` and trailing-slash redirects are 307, so the Worker takes those
addresses first (`run_worker_first`) and answers 308 as the site always has.

A page people come to from Google never stands in `run_worker_first`: everything there, like `/api/*` and an address without a file, answers 429
once the day's free requests are used up, while files go on being served. That's why `/compare` is a plain file since January 2027, whatever
stands behind its question mark. The page reads the two animals itself. A fight somebody sends has an address of its own, `/vs?a=…&b=…`: there
the Worker puts both names and their picture into the head, for the chat it lands in, and the page goes on under `/compare`.

Not checked, because it needs the owner's Cloudflare account:

- The first real upload (about 690 MB in 8,100 files) and its duration.
- That Render accepts all API traffic arriving from Cloudflare's Worker address. The
  `workers.dev` check in step 8 proves this before the domain moves.
- That the "Edit Cloudflare Workers" token can attach a custom domain (not needed: that
  step is done by hand).
- How the Worker's call behaves while Render takes a minute to start. Cloudflare's
  docs do not state a wait limit for it; the Worker answers 502 with a plain message if
  the call fails.
- Compression towards clients that accept neither Brotli nor gzip. Cloudflare's docs
  say it re-encodes for the client; the local runtime does not.
