# Extreme Diff, the endless edition

One page that needs nothing from outside, made for sites that carry small games (YouTube's Playables first). Name an animal
that wins the fight, but only barely. The rules of a fight, the numbers, the jokes, the sounds and the moves are the site's
own code (`astro/src/lib`, `astro/src/scripts`, `js/battle-engine.js`), so nothing is typed in twice.

| File | What it is |
|---|---|
| `src/host.js` | The only file that knows where the game runs: loading, saving, best score, language, sound, pause. Another site gets its own copy of these names. |
| `src/run.mjs` | The rules of an endless run: three lives, a gold zone that gets smaller, six cards to tap. No drawing. |
| `src/game.js`, `src/stage.js` | The screens and the arena. |
| `src/steady.js` | Timers that stand still while the game is held. |
| `words/` | The lines this edition adds, in eight languages. All others come from `data/tongues`. |
| `photos.json` | Every photo with its page, its photographer and its licence. Only public domain and CC0. |
| `build.mjs` | Packs `dist/` (for an upload) and `site/` (for our own address), and stops when something breaks YouTube's rules. |

```
node playable/tools/photos.mjs <folder of cut-outs>   # only after changing photos.json
node playable/build.mjs
node --test playable/test/run.test.mjs
```

A push to `claude/abs-playable` puts it at https://extremediff.animalbattlestats.com (`.github/workflows/playable.yml`).
Nothing on the site links there and search engines are told to leave it out.
