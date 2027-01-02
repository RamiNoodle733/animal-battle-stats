# The names of Rare Spawn in other languages

## Arabic road

Run `node scripts/rare-abroad/build.mjs 11 ar` from the project root with the supplied book in `.cache/ar-names/`. It reads the November 2026 lookup table, redirects, merged names, everyday words and their reviewed payments. The original animal page counts take precedence for Cat and Wolf. Existing calendars are preserved. There are no Arabic letter pages. The Arabic fixture is separate in `test/fixtures/rare-answers-ar.json`. Untranslated shared lines are empty in the Arabic section of `said/extra.json`.

## Shared pipeline

These scripts make `data/rare/abroad/<language>/` (what each file is: `docs/languages.md`). They run from the repo's folder, in this order. The
raw data is too big for the repo and lives in `.cache/rare-abroad` (not in Git).

| Step | What it does |
|---|---|
| `job/names.yml` + `job/names.mjs`, `job/look-ups.yml` | Run on GitHub's machines: every animal's names in each language from Wikidata, and how often each page of a language's Wikipedia was opened in the month |
| `job/second-names.yml` + `job/second-names.mjs` | The same place: every other title that leads to an animal's page ("Stute"). On one machine it's `redirects.mjs`, slowly |
| `more.mjs` | Animals the English game added by name (caterpillar, zebu, barn owl …), found by their English page. The list is in the script |
| `merge.mjs` | Puts all of it together: `got/labels.json`, and `got/looks.json` with the month's look-ups of an animal's page and of every title that leads there |
| `pages.mjs [codes]` | Everyday words whose own page hangs on another item ("Schleiereule"). Run `merge.mjs` again afterwards |
| `prep.mjs [codes]` | `<code>/all.json`: every animal with its names there and its look-ups there |
| `build.mjs <first day> [codes]` | `names/*.json`, `game.json`, `page.json`, `ladders.json`, and `.cache/rare-abroad/<code>/built.json`, `ladders.txt`. A language that has days keeps them (they are out, and friends' links count on them); the first day is only for a new one |
| `add.mjs <codes>` | Without the raw data: puts the `rows`, `more`, `looks` and words of `fix/<code>.json` and the long lists of `more/<code>.json` into the finished files and leaves everything else there as it is |
| `typed.mjs [codes]` | Which of the answers people would type (`typed/<code>.json`) are refused: `<code>/refused.txt`, `slips.txt` (a word taken for a slip of another one) and `plain.txt` (what an everyday word gets) |
| `check.mjs [codes]` | The best-known animals for somebody who speaks the language: `<code>/check.txt` |
| `letters.mjs [codes]` | `letters.json`, what "Tiere mit N" shows, and `<code>/shown.txt` |
| `fixture.mjs [codes]`, then `fixture.mjs` | The test's answers per language (several can run side by side), then all of them into `test/fixtures/rare-answers-abroad.json` |
| `updates.mjs <2026-12-27>` | Dates for missing addresses only in `data/page-updates.json` |

Where to correct a language:

- `base/<code>.json` supplies `names`, `general`, `kinds` and `never` when only Rare Spawn speaks a language. The builder uses
  `data/tongues/<code>.json` where the rest of the site already speaks it. `said/extra.json` supplies missing account and score lines.
- `spell` in `astro/src/lib/rare-abroad.mjs` is the shared spelling table for letters in addresses and filenames. Keep these spellings stable.

- `said/<code>.json`: every line of the game and its pages, the questions, and the words the questions look for.
- `typed/<code>.json`: about a thousand answers people would type, by question.
- `words.own` in `said/<code>.json`: words that mean the animal spelled exactly like them, although a better-known one has the same stem
  ("caballa" is a mackerel, no "caballo"). The build adds the clear ones by itself: "ворона" (crow) beside "ворон" (raven)
- `shown.mjs`: words that keep a name out of the examples and off the letter pages (gods, demons, saints …). Such a name still counts
  when somebody types it: "божья коровка" is a ladybug and nothing else. So never `drop` an everyday name because of such a word.
- `fix/<code>.json`: `names` `{ id: ["the name to show", "other names"] }`, `also` `{ id: ["another name"] }`, `as` `[["Kuh", id]]` (a plain word that
  counts as an animal with a longer name), `drop` `[id]`, `hide` `["name never shown on a letter page"]`, `words` and `no_words`
  `{ colour: [...] }` (more or fewer words for a question), `top` and `low` (the look-ups worth 10 and 100 points).
  `not` `["an English name"]` (its page there isn't the animal) and `pages` `{ "barn owl": "Tyto alba" }` (the page it really has).
  `looks` `{ id: number }` corrects November 2026 look-ups before the scale, aliases and examples are made.
  `rows` adds missing animals as `[Wikidata id or null, English name, groups, name to show, ...other names]`.
  Without an id the English name is the local key. Look-ups start at null.
  `more` `{ "the name shown there": ["another name"] }` adds names to an animal that is there already.
  `without` `{ "an English name": ["a name that isn't its name"] }`.
- Only in `fix/ja.json`: `kinds` `{ "a name that is there": "groups" }` (what Wikidata doesn't say or has wrong), `gone` (names that are taken out again), `seen` `{ name: number }` (the page with exactly that name was opened more often than the animal's own entry says), `like` `{ "a word for a whole kind": "the best-known animal in it" }`, `everyone` (names every child knows: 80 km at most). `add.mjs` makes `count.seen` in `game.json` from these three and gives the examples in `ladders.json` the same numbers,
  `short` (what a question with two choices calls each of them: "サメか、恐竜でどうぞ。") and `quiet` (spellings that count and are never shown).
- `more/ja.json` holds the long lists: animals people in Japan know and its Wikipedia has no page for. They count when somebody types them and are never
  suggested. Sources: the GBIF Backbone Taxonomy, iNaturalist's taxonomy and the family pages of the Japanese Wikipedia.
- `data/rare/abroad/ja/near.json`: what the game answers when a real animal doesn't fit the question ("ハイエナはハイエナ科。").
- `node scripts/rare-abroad/add.mjs ja` puts all of that into the game's files without the raw data. It changes nothing that is there. A letter that would
  pass 60 KB packed keeps its file, and what's new goes into pieces by the second letter: `k-a0.json`, `k-a1.json` (`count.split` in `game.json`). Pages that were
  opened before the release go on reading the old file names, so a name file is never renamed or cut apart.
- `words.wild` lists forms of "wild" to ignore when checking a longer name for a pig.
- `words.nothing` in `said/<code>.json`: everyday words that are no animal and never a slip of one ("Tisch" isn't "Fisch").

A name in `names` and `also` can be the Wikidata id or the English name. An everyday word without a page of its own never gets a made-up number: it
counts as its best-known animal through `as`. `build.mjs` prints the corrections that found no animal.
