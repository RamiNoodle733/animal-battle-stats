# Rare Spawn in English

Run the commands below from the repository root, one at a time. Node alone is enough.
The source dump and audit files live in `.cache/rare-names/` and stay out of Git.
No step downloads anything, changes photos, rewrites the calendar or builds another language.

| Command | Result |
|---|---|
| `node scripts/rare-names/points.mjs --save` | Before editing, capture every accepted plain spelling, its points and the existing positive fixture. Also save the distinct displayed names with their views and points. The file `points-before.json` is exclusive. Keep it through the comparison. |
| `node --max-old-space-size=1700 scripts/rare-names/build.mjs` | Rebuild the one-letter spelling files and two-letter answer files under `data/rare/names/`. Prints peak resident memory. |
| `node scripts/rare-names/extras.mjs` | Rebuild `ladders.json`, `credits.json` and `count.json` in `data/rare/`. Print the examples and scores. |
| `node scripts/rare-names/typed.mjs` | Exercise the game with the same files a player loads. Inspect `refused.txt`, `taken.txt`, `spelling.txt` and `top.tsv` in the cache. The last file gives the 1,500 most viewed names, monthly views, score source, groups and aliases. |
| `node scripts/rare-names/points.mjs` | Compare all saved animals and answers. X uses the question about containing X. A missing animal, changed score or lost answer fails the check. |
| `node scripts/rare-names/fixture.mjs` | Write `test/fixtures/rare-answers.json`. Refuses to drop a previous assertion, hide a refusal or accept a negative. |
| `node --import ./scripts/json-hook.mjs scripts/build-lion.mjs` | Rebuild the photo answers for Don't Wake the Lion. |
| `node --import ./scripts/json-hook.mjs scripts/build-letters.mjs` | Rebuild the letter pages' data. |
| `node --import ./scripts/json-hook.mjs scripts/rare-lists/traits.mjs` | Refresh the farm answer box and its featured breeds when the breed source changes. |
| `node --import ./scripts/json-hook.mjs scripts/build-rare-lists.mjs` | Rebuild the question pages' data using the existing traits. |
| `node --import ./scripts/json-hook.mjs scripts/build-boards.mjs` | Rebuild Common Spawn. The breed import should leave the same boards in the same order. |
| `node --test --test-concurrency=1 test/rare-names.test.js test/rare-spawn.test.js test/letters.test.js` | Check exact animals, scores, refusals, the lists and baby names. |

## Farm breeds

`breeds.json` is the reviewed November 2026 extract, sorted by human page views.
Each row contains the kind, views, name without the kind, matching word questions
and any alternate names. An initial `!` requires a kind, as in `!Polish` for
Polish chicken. Existing exact spellings still win. Use the name players see
when deciding place, colour, food, named, job and body. The game's substring
search otherwise finds e.g. “chin” in “Cochin”. Only the 60 most viewed breeds
are featured on the farm page. All the others are accepted in its box.

`breeds.mjs` runs after the old scoring pass. A breed already present retains its
published record, even when the separate page count differs. The four zero-view
pages use the usual 100-point cap. Charolais and Limousin have no cattle counts
in this dump. On the mammal and farm questions they use Cattle. Their horse
answers remain available. Bantam already has a poultry page.

## Source files and the first reconstruction

The November dump uses `d4/views.tsv.gz`, `d4/red.tsv.gz` and `d4/extra.tsv.gz`.
Keep `all.json`, `g-*.json`, `g2/*.json`, `x-common.json`, `x-dogs.json`, `x-cats.json`,
`x-horses.json`, `n-altc.json`, `looks.json`, `photo.json` and the original `used.json`.
The last file holds the original example photo pool and credit order. The build writes
`rebuilt-latin.json` and `rebuilt-used.json` separately.

The supplied copy omitted `g2/` and `cand/`. The complete groups are also in the local
list cache. This copy has already been staged. To stage it again in an unprepared copy,
run this PowerShell command once from the root.

    New-Item -ItemType Directory -Force .cache/rare-names/g2 | Out-Null; Get-ChildItem .cache/rare-lists/groups/*.json -Exclude 'g-*' | Copy-Item -Destination .cache/rare-names/g2

`selected.txt` recovers reviewed candidate pages from the old export. `recovered.txt`
preserves the remaining differences where those decisions affected spellings, membership
or tie order. Each line replaces one shard's group at one exact view count. These rows
belong to this dump only. Recheck them before switching dumps. No build reads an old
output shard. `photos.txt` and `credit-order.txt` account for the later photo batch.
`bad.json` excludes the original rejected IDs, subject to those later replacements.
Only files already under `images/rare/` can be linked.

For the historical reconstruction, run the build with `--baseline` and then run extras.
This writes the December 27 input version to the same paths. Compare with the original
checkout, then run the normal build and extras again to restore the second reading.

## Where to make a correction

The text tables are tab separated. Lines beginning with # are comments. A dash means
no group. Question IDs and group letters come from `astro/src/lib/rare.mjs`.

- `by.txt`, `alone.txt`, `pouch.txt`, `last.txt` and `gaps.txt` give taxonomy, fallback groups and ordered patterns. `exclude.mjs` and `pigs.txt` filter source data and examples.
- `hand.txt` preserves the first review. A colon adds a page, = adds an alias, == makes it exclusive and > borrows another page's score. The final column preserves historical order. `say.txt` names pages in English. `only_sounds.txt` prevents misleading word endings from setting scores.
- Use `pages.txt` for a measured page and `as.txt` for a word without a separate count. Each source must exist. `aliases.txt` adds spellings after scoring. Repeat a spelling for several animals when the question decides which fits. `groups.txt` adds a valid group.
- `shown.txt` corrects capitalization, punctuation or singular forms without changing list keys. `previous.txt` preserves the published points on specific corrected guesses. It never supplies a page view count. A different question or spelling uses the real animal's score.
- `typed.txt` and `wrong.txt` are the positive and negative cases. They include the old manager, kid, world, hobby, nerd and both more lists. `ambiguous.txt` documents old proposed negatives that already counted as legitimate second meanings. Review each new refusal before updating the fixture.
