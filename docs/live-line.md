# "Live on YouTube now"

While our own stream is on, the site's visitors can get there in one tap: a red LIVE in the header, a line on the home page and under the
daily game's score, and a button on Versus where the Roblox button stands. Nothing moves when it comes on: it takes the place of words or of
that button. The chat game's pages (/vs-chat, /join) never show it, because the stream shows them, and nobody sees it in the middle of the
daily game.

## Switching it on and off

Nobody has to release anything. From any folder, about a minute:

```
gh workflow run live-line.yml -R RamiNoodle733/animal-battle-stats --ref main -f link="https://www.youtube.com/watch?v=..." -f until=18:43
gh workflow run live-line.yml -R RamiNoodle733/animal-battle-stats --ref main
```

The first shows it until that time today (Central), the second takes it away. Pages that are open follow within three minutes. A link that
isn't a stream on www.youtube.com is refused.

## A new day

A page asks only on the days in `astro/src/lib/live-hours.mjs`, so on all other days nobody is asked for anything. A stream on a later day
needs that day in there first, and that is a release. On the days in the list the hour doesn't matter.

## How it works

- `edge/live.mjs` is a Cloudflare Worker of its own (`abs-live`) behind `/api/live`. The stream is its secret `STREAM`, which releases leave alone.
- `astro/src/scripts/live-now.js` asks it, fills in the link and sets `is-live-now` on the page; `components/LiveNow.astro` is what shows.
- Clicks count in Google Analytics as `social_click` with `youtube` and the page.
- Tests: `test/live-line.test.js`, `scripts/live-now.test.js`.
