# Rooms for You vs. your chat

The streamer presses "Open a room" on `/vs-chat` and gets a five-digit code. Viewers open
`animalbattlestats.com/join`, type it and answer from their own phone. Works with any stream, a call or a classroom.

| File | What it is |
|---|---|
| `astro/src/lib/room.mjs` | Everything the pages and a room say to each other, and what each end accepts |
| `astro/src/scripts/room-link.js` | The line from a page to a room: `openRoom`, `roomFromBefore`, `hostRoom`, `joinRoom`. It calls again by itself |
| `edge/rooms.mjs`, `edge/rooms.wrangler.jsonc` | The rooms, in a Cloudflare Worker of their own (`abs-rooms`). The site's Worker passes `/api/room` on to it |
| `test/rooms.test.js` | The rules of a room, without Cloudflare (part of `npm test`) |
| `scripts/rooms-crowd.mjs` | A crowd of pretend players against a real room: exact count, dropped lines, a streamer who reloads |

The streamer's page runs the match and counts the votes. A room checks what is said, passes it on, and forgets
everything when it closes: when the streamer closes it, 15 minutes after the streamer left, or after an hour in
which nothing happened.

## Try it here

After `npm run build`, the whole site with real rooms, and no way to reach the live backend:

    npx --yes wrangler@4.172.1 dev --config edge/wrangler.jsonc --config edge/rooms.wrangler.jsonc --port 8799 --var ABS_ORIGIN:http://127.0.0.1:9

Then open http://127.0.0.1:8799/vs-chat, and /join in a second window.
