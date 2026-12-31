# Lists of animals: by letter and by question

"Animals that start with N", "Animals with stripes", "Animals native to Australia", "Rare sharks". People look these up before they answer a game
like Rare Spawn, so every page puts the rare ones first and shows what each is worth there.

| File | What it does |
|---|---|
| `astro/src/lib/rare-lists.mjs` | Every list by question: its address, its words, the well-known animal on top, one thing worth knowing |
| `data/rare/traits/<id>.json` | Which animals belong to it, by the names Rare Spawn uses. `also`: plain words like "snake" that hold too, the box takes them and the page doesn't show them. Lists like "Rare sharks" have no file, the game's own question decides |
| `scripts/rare-rows.mjs` | Which of them a page shows: photos from rare to well known, names by kind. Names nobody would recognize stay out |
| `scripts/build-letters.mjs`, `scripts/build-rare-lists.mjs` | Write `data/letters.json` and `data/rare-lists.json`. Run both by hand when names, photos or traits change |
| `astro/src/components/RarePage.astro` | The page itself, with the box from `LetterTry.astro` and `astro/src/scripts/letter-try.js` |
| `test/letters.test.js`, `scripts/letters.test.js` | The game judges every name the way the page shows it; the box takes what people type first |

A new list: add it to `rare-lists.mjs`, say in `scripts/rare-lists/traits.mjs` which animals belong to it, and give its address a date in
`data/page-updates.json`. Then:

    node --import ./scripts/json-hook.mjs scripts/rare-lists/traits.mjs
    node --import ./scripts/json-hook.mjs scripts/build-rare-lists.mjs

When the game accepts a wider group than a question asks for, `examples` in `rare-lists.mjs` filters the names and photos on the page. The box still uses the game’s rule. For the number shown, use `examples(one.id, listPage(one)).names.length`.

The raw lists `traits.mjs` reads (families from Wikidata, Wikipedia's categories) lie in `.cache/rare-lists` and aren't in Git. The word people add
most to such a search is "niche", then "rare", then "obscure" (Google's search box, December 26, 2026).

Where the traits come from: whole families that share the trait (Wikidata, December 2026), categories of English Wikipedia, animals whose own article
says it, and names that say it themselves ("striped", "spotted"). Every shown name was read once more against its list. An animal that isn't on a list
gets "We don't have that one on this list", never "wrong": the lists are long, not complete.

## Google

Since December 30, 2026 Google leaves out the lists and the letter pages of every language. The switch is
`LISTS_ON_GOOGLE` in `astro/src/lib/google.mjs`, and `test/google-lists.test.js` checks that no other page is left out.
The pages stay open and linked. They have a sitemap of their own, `sitemap-lists.xml` (named in `robots.txt`), so Google
reads the change soon; it can go once Search Console shows them as excluded. Other search engines find them as before.

Since December 31, 2026 the fight pages follow the same rule: only those stay on Google that somebody has opened from a
Google search at least once. Their addresses are in `data/fights-on-google.json`, the switch is `FIGHTS_ON_GOOGLE` in the
same file as above.
