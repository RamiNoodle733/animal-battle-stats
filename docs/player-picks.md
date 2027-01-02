# Player picks

The site builds four sections from two aggregate exports. Extreme Diff counts account players’ daily and extra rounds together (`both`). Players choose the animal. Our game decides the result. The simulator export has gaps, so use “fights we counted”. Its visitors are distinct devices. Order pairs by visitors, then fights.

Keep both source files in the ignored `.cache/` folder. From the repository root run

```sh
node scripts/build-player-picks.mjs .cache/what-players-send.json .cache/what-people-fight.json
npm run build
node --test test/player-picks.test.js
```

Keep only `data/player-picks.json` in Git. The builder checks that picks, outcomes and opponent totals agree. The filtered rows cover only part of each total. The pages need no API call. A missing file or fewer than 2,000 picks restores the previous pages.

* Show an animal’s record with its pick count only after 20 picks by five players. Round average remaining HP on wins. Omit Human, excluded animals and aliases. Keep a tied top choice only if it meets the same record limits.
* Rank opponents after 20 fights by the fraction beaten. The local calendar from Who Barely hides each opponent on its day and the day before, with alternates for the three places.
* Require five visitors for both the pair and its animals. Profiles link to the simulator when the pair lacks a page. The twelve on /compare are the pairs with the most visitors, without its starting pair, shown by how often they were checked. Only those with their own page go into the structured list. The separate /compare/all directory keeps each existing fight address once.
