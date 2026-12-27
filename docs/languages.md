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

## Rare Spawn

`/de/rare-spawn`, `/es/rare-spawn`, `/fr/rare-spawn`, `/it/rare-spawn`, `/pl/rare-spawn`, `/pt/rare-spawn`, `/ru/rare-spawn`, `/tr/rare-spawn`, `/nl/rare-spawn`, `/sv/rare-spawn` and `/id/rare-spawn` are the same game with everything else
of their own: the questions of each day, the animals' names, and the points, which go by how often people opened an animal's page on the
Wikipedia of that language in November 2026. Each has `/unlimited` too. A day pays once per account, whatever language it was played in.

| File | What it is |
|---|---|
| `data/rare/abroad/<language>/game.json` | Every line by its English one, the names of the five kinds, the comments, the verdicts, each question with what it says to an animal that doesn't fit, the words the questions look for (colours, jobs, body parts), the scale of the points, and the days |
| `data/rare/abroad/<language>/names/<letter>.json` | What people type and the animal it is, by the first letter. A letter with many names comes in pieces: `c.json` has its best-known animals, `c0.json`, `c1.json` … the others by their second letter (`count.split` in `game.json`), so a phone never fetches much |
| `data/rare/abroad/<language>/ladders.json`, `page.json`, `letters.json` | The examples after an answer, what the pages say, and the animals of every letter |
| `astro/src/lib/rare-abroad.mjs` | The rules: which names are the same word ("Löwe", "Löwen"), what fits a question, slips of the finger. The page and the server (`lib/rare.js`) both use it |
| `astro/src/lib/rare-tongues.js`, `letters-abroad.js` | What the pages are built from |

"Tiere mit N", "animales con N" and so on (`astro/src/pages/[tongue]/[letters].astro`) show the same animals by letter.

A day that has been out never changes, and new days go to the end of the plan. `test/rare-abroad.test.js` has right and wrong answers in every
language, `scripts/rare-abroad.test.js` plays a day in each of them.


Russian, Turkish, Dutch, Swedish and Indonesian start on day 7. Russian shares the site's fighter names.
For the other four, `scripts/rare-abroad/base/` supplies names only for Rare Spawn. Their fight links open in English.
The account and score lines for these editions live in `scripts/rare-abroad/said/extra.json`.

`spell` in `astro/src/lib/rare-abroad.mjs` is the permanent ASCII spelling table shared by page addresses and names files.
A whole spelling comes before any part number, as in `zh0.json`. Russian ё shares е, while й stays separate.
Letter pages keep Swedish Å, Ä, Ö and Turkish Ç, Ş, Ö, Ü, I, İ distinct. Game questions use the plain letter.
Regenerate with `node scripts/rare-abroad/build.mjs 7 ru tr nl sv id` and the matching `letters.mjs` command.
`updates.mjs` dates new addresses only.
