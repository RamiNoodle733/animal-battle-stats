# Don't Wake the Lion

`/dont-wake-the-lion` (short: `/lion`) is a party game for two to eight friends, each on their own phone. A question comes up, they name an
animal in turn, and whoever runs out of time wakes the lion and loses a life. The last one left wins. It's free and needs no account.

`/lion` is said and shown in our videos and stands nowhere else, so it carries a mark (`utm_source=video`, in `vercel.json`): visits through it are the videos'.

| File | What it is |
|---|---|
| `astro/src/lib/lion.mjs` | The rules, without a clock of their own. The room and the page of somebody alone run the same ones |
| `astro/src/lib/lion-questions.mjs` | Which of Rare Spawn's questions come up, the easy ones first |
| `data/lion.json` | Well-known answers to each of them, for "nobody said". `node scripts/build-lion.mjs` writes it |
| `edge/party-room.mjs` | A party: one Durable Object each. It keeps the time and judges the animals. What it and a phone say to each other is at its top |
| `edge/party.mjs`, `edge/party.wrangler.jsonc` | The Cloudflare Worker (`abs-party`), which also has our own counter (`docs/tally.md`) |
| `astro/src/components/LionGame.astro`, `astro/src/scripts/lion.js` | The page |
| `astro/src/scripts/lion-pay.js`, `lib/lion-pay.mjs`, `lib/lion.js` | What a party pays (`docs/ECONOMY.md`) |

A party's link is the page's address with its five numbers, `/dont-wake-the-lion#40721`. A browser makes up letters of its own for each party,
so a reload or a dropped line comes back to the same seat. Nobody types a name: everybody gets an animal and a color. On other people's screens
there are only names of real animals from our own list, never what somebody typed.

A party ends 15 minutes after the last person left, or after three hours in which nothing happened, and then nothing of it is kept.

## What is counted

Without names, in our own counter: `party_start` (parties that played, with at least two phones), `party_game` (their games), `party_people`
(everybody once per party), `party_new` (those whose browser had never kept anything of ours) and `party_finish`. A party with an automated browser in it isn't counted.

## Try it here

    npx --yes wrangler@4.172.1 dev --config edge/party.wrangler.jsonc --port 8798 --var ABS_EDGE_SECRET:only-for-tests
    SITE=http://127.0.0.1:8798 node --test scripts/party.test.js

The page needs the whole site with its Workers, as in `docs/rooms.md`, with `--config edge/party.wrangler.jsonc` added and
`ABS_EDGE_SECRET=only-for-tests` in `edge/.dev.vars`:

    node --test scripts/party.test.js scripts/lion.test.js

## What it costs

Nothing, on Cloudflare's free plan. A party takes one row when somebody comes or goes and one per question, and Durable Objects count twenty
messages of a phone as one request. While a game runs the room stays awake: about 60 GB-seconds for eight minutes, out of 13,000 a day that
the streamers' rooms share. In the lobby and at the end it sleeps with every line open.
