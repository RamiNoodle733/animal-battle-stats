# The game in nine languages

`/vs-chat` and `/join` speak English, German, Spanish, French, Italian, Polish, Portuguese, Russian and Japanese, and in
each of them the chat finds the animals by their names there as well as in English. A page starts in the browser's own
language, `?lang=de` in the address or the list under the buttons changes it, and each phone goes by its own browser.
Streamers' own links (`/vs-chat#name`) start in English unless they say `?lang=`.

`/fight` does the same, and the line it gives a streamer for a chat bot says `?lang=de`: the bot then speaks German, and the
chat can type the animals in German or in English.

| File | What it is |
|---|---|
| `data/tongues/daily/<language>.json` | The seven fights of the day (`/extreme-diff`): its own `lines`, and the animals' `jokes` by the moment they fit ("me.extreme": your animal after a very close win). The jokes are written new in each language, never translated |
| `data/tongues/<language>.json` | `names`: every animal's name and other ways to type it. `general`: words for a whole group, by the English word ("bear"). `kinds`: more of those that English has no word for. `never`: insults that are also an animal, which never send one in. `lines`: what the pages say, by the English line |
| `astro/src/lib/tongue.mjs` | `say('Next round')` and the few things that change with the language: names, weights, times |
| `astro/src/lib/tongue-finder.mjs`, `tongue-chat.mjs` | Which animal a chat message means, and the words around it that mean nothing |
| `astro/src/lib/tongue-fight.mjs` | The words around the animals in `!fight` ("gegen", "100 Menschen"), and the animals nobody gets for the day there because the name is also an insult |
| `astro/src/scripts/tongue.js` | Picks the language, loads its file and translates what stands in the page. English loads none of it |

`/extreme-diff` speaks the same languages, with the same choice. Grades, HP, XP, BP, BattlePoints and "Player 37" stay
English everywhere, and so do the themes staff make (`/extreme-diff#siege`) unless they have words of their own.

A new line goes into the code in English, as `say('...')` or in the page, and into all eight files. Numbers and names are
`{gaps}`, and a line is worded so that any number fits. `test/tongues.test.js` fails when a line, a gap or an animal is
missing. `node scripts/tongue-pictures.cjs <folder>` plays a match in every language and shows each step, what doesn't
fit and what is still English, and `node scripts/daily-pictures.cjs <folder>` does it for the seven fights of the day (on
GitHub both are the workflow "Pictures of every language").
