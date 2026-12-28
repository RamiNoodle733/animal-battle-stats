# Accuracy pass, December 2026

A full check of the ratings and the who-would-win engine, done 2026-12-09 on branch `claude/abs-accuracy-pass` (from `claude/abs-render-host`, the branch Render builds) and released that day as version 4.26.0.

In short: on 262 well-known matchups the old engine picked the wrong winner 24 times and was 18.3 points off on average. The new one picks the right winner in all 262 and is 5.8 points off. Group fights follow one rule, 68 animals had ratings corrected, and the site now says what kind of fight it scores.

## The fight the site scores

Set by the owner on 2026-12-09. The site is for power-scaling arguments (could five men beat a gorilla, a blue whale against two great whites, could you beat a kangaroo), so the fight is an even, all-out one.

- **Neutral ground.** Neither side gets its home terrain. That is how a shark can be matched with a bear.
- **All-out.** Both sides are at full ability and fighting to win. Nobody runs and nobody holds back.
- **Terrain is an extra.** The Arena switch on the Versus screen moves the fight onto land or into deep water for fun. Every published result is the neutral one.

What follows from it: a calm nature does not lower a rating, but build and fighting skill do. Ambush is not modeled.

## What was wrong

1. **The curve was too soft.** A typical animal ten times heavier than its opponent won only about 75% of the time. Lion vs pronghorn was 53%, lion vs snow leopard 51%, and hyena beat lion 51%.
2. **The wrong stats carried the weight.** Agility, stamina, intelligence and special made up 47% of the result, so fast, clever, tireless animals beat much stronger ones. The lion ranked 69th on the power index.
3. **Relatives were rated out of step.** Tiger attack was 85 against the lion's 70 at the same size. A 50 kg python had attack 72, above the lion. The alligator had more defense than the polar bear. A 6 g poison dart frog had the defense of a zebra. 49 attack or defense ratings were more than 8 points away from what the animal's size and body plan predict.
4. **Groups broke basic rules.** One on one, chances were capped at 5% to 95%, but groups at 1% to 99%, so adding a second mosquito against an elephant lowered the chance from 5% to 1%. Small animals got less from numbers on one side only, so 10 lions vs 10 hyenas gave a different answer than 1 vs 1, and a million bees lost to one man.
5. **Specialists lost to their own prey.** The cobra beat the mongoose 68% and the rabbit beat the stoat. The six ratings cannot show an edge that works against one kind of opponent only.
6. **A group of loners counted the same as a pack.** Ten tigers got the same credit for their numbers as ten lions or ten wolves.
7. **The screens could disagree.** The bracket game left body weight out, so it could give a different answer than the Versus screen for the same fight.
8. **Two placeholder weights:** the Bullet Ant at 2 g (real workers are about a tenth of a gram) and the Huntsman Spider at 170 g, heavier than the Goliath Birdeater, the heaviest spider there is.

## What changed

**The engine** (`js/battle-engine.js`, version 0.4.0). Still one formula, no randomness:

    margin = sum of (stat gap x weight) + 12 x log10(weight ratio) + specialist points + numbers
    numbers = 10 x ln(count) for each side, less up to 4 points for animals that do not fight as a team
    chance = 1 / (1 + e^(-margin / 6)), kept between 1% and 99%

| | Before | Now |
|---|---|---|
| Attack, defense | 28%, 25% | 40%, 34% |
| Agility, stamina | 16%, 14% | 12%, 5% |
| Intelligence, special | 7%, 10% | 5%, 4% |
| Ten times the body weight | 8 points | 12 points |
| Points for 73% / 88% / 95% | 15 / 30 / 44 | 6 / 12 / 18 |
| Limits | 5% to 95% alone, 1% to 99% in groups | 1% to 99% everywhere |
| Groups | 20 x ln(count), cut for the lighter side | 10 x ln(count), a little less for loners |
| Specialists | none | 8, each with a written reason |
| Terrain | none | optional: land or deep water |

The weights, the size term and the curve were fitted to a reference set of 262 one-on-one matchups, 32 group fights and 10 arena fights whose answer is seen in the wild or widely agreed (`scripts/audit/reference-matchups.js`; each row says which).

**Groups.** Ten times the numbers counts about the same as ten times the body weight, so a group fights roughly like one animal of the group's total weight. Adding a fighter always helps and the answer is the same whichever side is typed first. Fighters that work as a team (42, counting people: wolves and dogs, lions, hyenas, chimpanzees, elephants, buffalo, orcas, the social insects) get full credit for their numbers. Loners lose up to 4 points, so two lions beat one lion 76% and two tigers beat one tiger 69%. N against N is the 1 v 1 result when both sides fight the same way, and moves a little towards the team when only one side is one: ten lions beat ten tigers 56%, though one tiger beats one lion 59%.

**Specialists** (`data/battle-traits.json`). A short table of hunters with a known edge over one kind of opponent. The points are added to the margin and the reason is shown on the page.

| Hunter | Against | Points | Now |
|---|---|---|---|
| Mongoose | venomous snakes | 22 | beats the Indian Cobra 71% and the Black Mamba 63%, even with a Rattlesnake, loses to the King Cobra 29% |
| Tarantula Hawk | tarantulas | 19 | beats the Mexican Red-knee 80%, loses to the Goliath Birdeater 21% |
| Fisher | Porcupine | 18 | 72% |
| Opossum | Rattlesnake, Bushmaster | 15 | 59% and 62% |
| Stoat | Rabbit | 11 | 75% |
| Hedgehog | venomous snakes | 10 | beats the Saw-scaled Viper 90% |
| Secretary Bird | snakes | 9 | beats the Black Mamba 79% |
| Great Horned Owl | Skunk | 5 | 72% |

**The Arena switch** (Versus screen only). Each animal has a level on land and in deep water: at home, slowed (6 points off), fights poorly (15 off) or cannot fight there (100 off). 61 animals cannot fight on land, and 22 cannot fight in deep water (apes, spiders, scorpions, ants, land tortoises). Equal levels cancel. A few results, as the chance for the first animal on neutral ground, on land and in water:

| Matchup | Neutral | Land | Water |
|---|---|---|---|
| Great White Shark vs African Lion | 97% | 1% | 99% |
| Saltwater Crocodile vs Bengal Tiger | 80% | 60% | 92% |
| Grizzly Bear vs Bull Shark | 62% | 99% | 12% |
| Polar Bear vs Walrus | 46% | 70% | 24% |
| Bengal Tiger vs African Lion | 59% | 59% | 86% |
| Gorilla vs House Cat | 99% | 99% | 1% (gorillas cannot swim) |

**The detailed ratings stay out of the formula.** The twelve sub-ratings on each animal page (raw power, weaponry, ferocity and so on) were tested as inputs. Using them in place of the six headline stats made known matchups worse (7.0 points of error against 6.5, and 7.6 on matchups held back from the fit, with 5 wrong winners). Adding them on top fitted better in the sample (6.2) and worse out of it (7.2). So the six headline ratings decide, and the twelve describe how an animal fights.

**The ratings.** 68 animals corrected, 100 values, all listed with the old value, the new value and the reason in `data/stat-corrections.json`. The research import applies that file last, so a rebuild keeps them. The method: attack and defense follow body weight closely across the roster, with a steady offset for each body plan (big cats, bears, crocodilians, venomous snakes and so on, `scripts/audit/archetypes.js`). Ratings more than 8 points off their group's line were moved to it, unless the animal has a written reason to differ. The biggest:

- Tigers: attack 85 and 84 to 73, defense 61 to 55. Lion: attack 71, defense 56, and agility, stamina and special raised to the level of the other big cats.
- Crocodilians: saltwater 92/83 to 80/70, Nile 89/80 to 78/68, alligator 84/77 to 73/63.
- Constrictors: attack 70 to 72 down to 55.
- Bears, buffalo, gorilla, wolf, hyena: a few points each, onto their lines.
- Small cats raised (house cat attack 24 to 31). Cougar raised (defense 34 to 42).
- Defense that was really a deterrent moved out of defense: poison dart frog 43 to 10, pufferfish 56 to 40, porcupine 67 to 58, naked mole rat 24 to 5. The toxin, spines or spray still count under Special.
- Gaboon Viper: attack 53 to 60. It was marked down for a calm nature, which does not count in an all-out fight.
- Weights: Bullet Ant 2 g to 0.1 g, Huntsman Spider 170 g to 10 g. Both are estimates, because no measured weight exists for either; the reasons are in the file.

**Power index and tiers** (`lib/animal-metrics.js`). The power index uses the engine's weights, so it changed with them. Tier floors moved (S 70, A 59, B 46, C 34, D 24) so each tier holds about as many animals as before. The lion goes from rank 69 to 37, the pronghorn from 51 to 140.

**The Human**: attack 32 to 36 and agility 40 to 50. An unarmed man was no better than even against a coyote. People count as a team.

**The site.**

- The Versus screen has the Arena switch. Its Verdict tab lists how the model scored the fight: what each rating, body weight, a specialist edge, the arena and the numbers were worth, and to which side. The open Versus screen, where groups and arenas are set, has the Verdict tab now too.
- Every screen builds the engine's input in one place (`astro/src/scripts/fighter.js` in the browser, `lib/battle-traits.js` on the server), so the Versus screen, the bracket game, the matchup pages and the API give the same answer.
- Matchup pages say so when a specialist edge is in play, and the note on water animals comes from each animal's own home ground.
- The About, Powerscaling, bracket game and llms.txt text describes the neutral all-out fight, the specialists, teamwork and the Arena switch.
- The win chance bar no longer cuts off its number at 1% against 99%.

**Matchup pages keep their addresses.** The site builds a page for each animal against its nearest rivals on the power index, and puts the higher-ranked animal first in the address. With the new rankings, 678 of the 912 animal matchup pages would have lost their page and 100 more would have moved. All 912 are kept at their address (`data/matchup-pages-frozen.json`), and the new nearest rivals get pages too: 688 new pages, 1,600 in all.

## Before and after

| Matchup | Before | After |
|---|---|---|
| Bengal Tiger vs African Lion | Tiger 69% | Tiger 59% |
| African Lion vs Gorilla | Gorilla 53% | Lion 71% |
| Grizzly Bear vs Gorilla | Grizzly 55% | Grizzly 72% |
| Grizzly Bear vs African Lion | Grizzly 58% | Grizzly 51% |
| Polar Bear vs Grizzly Bear | Polar Bear 70% | Polar Bear 86% |
| Polar Bear vs Siberian Tiger | Polar Bear 61% | Polar Bear 82% |
| Orca vs Great White Shark | Orca 72% | Orca 95% |
| Saltwater Crocodile vs Great White Shark | Shark 64% | Shark 87% |
| Hippopotamus vs Nile Crocodile | Hippo 63% | Hippo 95% |
| African Elephant vs Rhinoceros | Elephant 68% | Elephant 89% |
| Jaguar vs Leopard | Jaguar 61% | Jaguar 79% |
| African Lion vs Hyena | Hyena 51% | Lion 89% |
| African Lion vs Snow Leopard | Lion 51% | Lion 89% |
| African Lion vs Pronghorn | Lion 53% | Lion 98% |
| Gray Wolf vs German Shepherd | Wolf 64% | Wolf 75% |
| Gray Wolf vs Cougar | Wolf 52% | Cougar 77% |
| Chimpanzee vs Human | Chimp 64% | Chimp 76% |
| Gorilla vs Human | Gorilla 79% | Gorilla 98% |
| Kangaroo vs Human | Kangaroo 72% | Kangaroo 83% |
| Honey Badger vs African Lion | Lion 72% | Lion 99% |
| Mongoose vs Indian Cobra | Cobra 68% | Mongoose 71% |
| King Cobra vs Mongoose | Cobra 80% | Cobra 71% |
| Stoat vs Rabbit | Rabbit 51% | Stoat 75% |
| 100 men vs 1 gorilla | Men 96% | Men 98% |
| 10 men vs 1 gorilla | Men 71% | Men 51% |
| 5 men vs 1 gorilla | Men 56% | Gorilla 75% |
| 1 blue whale vs 2 great whites | Whale 65% | Whale 97% |
| 10 lions vs 10 tigers | Tigers 70% | Lions 56% |
| 3 wolves vs 1 grizzly | Wolves 57% | Grizzly 79% |
| 10 hyenas vs 1 lion | Hyenas 90% | Hyenas 85% |
| 10 lions vs 1 elephant | Elephant 71% | Elephant 92% |
| 1,000,000 bees vs 1 man | Man 83% | Bees 99% |
| 2 mosquitoes vs 1 elephant | Elephant 99% (was 95% against one) | Elephant 99% |

Where group fights turn even now: 10 men against a gorilla, 17 men against a lion or a grizzly, 3 men against a kangaroo, 4 hyenas against a lion, 7 wolves against a grizzly, 20 wolves against a bull bison, 3 lions against a Cape buffalo, 45 lions or 54 tigers against a bull elephant, 19 great whites against a blue whale, about 12,000 bees against a man.

## The audit and the tests

`node scripts/audit/battle-audit.js` checks every stat, the trait table, all 59,685 one-on-one pairs, both arenas for every pair, group growth on 351 pairs and the reference set. Add `--baseline f1e50bbb` for the before/after figures, `--verbose` for every flag.

| Check | Before | Now |
|---|---|---|
| Attack or defense out of line | 49 | 0 |
| Wrong winner on known matchups | 24 of 262 | 0 of 262 |
| Mean error on known matchups | 18.3 points | 5.8 points |
| Lighter animal clearly favoured over one 10x heavier, no reason | 16 | 0 |
| Chance falls when a side adds fighters | 133 cases | 0 |
| N v N differs from 1 v 1 without a reason | 1,050 cases | 0 |
| Group fights outside their expected range | 14 of 32 | 0 |
| Arena fights outside their expected range | no arenas | 0 of 10 |
| An animal more at home yet worse off (119,370 arena pairings) | no arenas | 0 |
| Not a number, or the two sides not adding up to 100% | 0 | 0 |

`test/battle-accuracy.test.js` runs the same checks in `npm test` (16 tests), so a new animal with out-of-line ratings, a formula change that flips a known winner, a group rule that lets numbers hurt, a specialist edge that leaks to other opponents, or a screen that builds its own input fails the tests. The deploy workflow runs the build only, not the tests, so run `npm run preflight` (lint, build, tests, page budgets, version check) before a push. A new animal must be placed in a body-plan group in `scripts/audit/archetypes.js` and given a home ground in `data/battle-traits.json`.

All 314 tests pass against a full production build (2,059 pages), lint is clean and the page size budgets hold. The Versus screen was checked in a browser at desktop and phone size, served from the built site without a database.

## Known limits

- **Largest gaps left on known matchups.** House cat against rattlesnake (the cat gets 16%; about even is more likely), cheetah against impala (53%; in the wild the cheetah wins far more often, but there the impala runs), humpback whale against one orca (51%; humpbacks drive orcas off). The winner is right in each; the size of the win is not.
- **The specialist table is short and set by hand.** Eight entries. More can be added, each with a reason.
- **The arenas are coarse.** Land and deep water only, with four levels. Shallows, trees, ice and the air are not modeled, and flying is not an edge.
- **Insect swarms** are rough. Bees are about right (a few thousand stings are deadly); the hornet figure (about 2,700 to be even with a man) is likely too high.
- **Chances are editorial.** They are fitted to judgment calls about known matchups, not to measured fight records. The site already says so.
- 56% of all possible pairs sit at the 1% or 99% limit. That is expected with a roster from mosquito to blue whale, but it means most random pairings are not contests.

## What the Roblox game would need

Not touched in this pass. The game's combat stats are a frozen older copy (`tools/data/battle-snapshot.json`), so the game and the site already differ and now differ more: the site's ratings changed for 68 animals. To bring the game in line it would need a new snapshot from `animal_stats.json` and then a balance pass, because lower tiger and crocodile attack and the new tiers change how hard fights are. Specialists, teamwork and home ground live in `data/battle-traits.json` and the game has none of them. That is a game design decision, not a data fix.

## Release

Released as version 4.26.0 on 2026-12-09, with the owner's yes. The catalogue is read from the repository, so no database step was needed. The steps: bump the site version with a changelog entry, commit, push to `claude/abs-render-host` (which starts the Render deploy), then pin the released commit in the Pages workflow on branch `abs-readonly-pages`, which redraws the battle cards and link previews the live site points to (`docs/standalone-host.md`). What changed for visitors: win chances and some winners on matchup pages, tiers and ranks on the tier list, 688 more matchup pages, the Arena switch and the scoring list on the Versus screen. No existing address changes.

## Fact check, 2026-12-10

A second look, at the facts rather than the ratings. Checker agents compared every animal's listed facts with published sources, and a second agent tried to refute each flag: 346 animals, 181 flags confirmed, 63 uncertain, 13 refuted. This section is what was done with the 181. The uncertain and refuted ones were left alone.

**Two kinds of flag.**

- **Fields no research report covers (146 flags, all corrected).** Whether an animal lives in groups, whether it is active at night, its habitat line, its diet list and the notes in `battle_profile` pass straight through from the first catalogue, or from a new animal's base file. Many still held defaults: 214 of 346 animals were "social" and 97 had the habitat "Varied". The 146 flags became 159 corrected values for 82 animals in `data/fact-corrections.json`: 44 animals are no longer social (the black bear, the bobcat, the koala, two of the four owls), 32 are now nocturnal and the okapi no longer is, 29 habitat lines, 30 diet lists, 19 environment labels and 4 strength notes. Every entry has the old value, the new value, the reason and the address of its source. `lib/fact-corrections.js` applies the file in the research import, after the stat corrections, and stops the import if a record holds neither the old value nor the new one. `test/fact-corrections.test.js` holds it in place.
- **Fields the research reports do cover (35 flags, 1 corrected).** Weight, top speed, bite force, lifespan, height, length and description text. Each flag was read against the animal's research report. One is a real error (the anglerfish, below). The other 34 are sourced choices or deliberate blanks, and stay:
  - Bite force, 8 flags. The checkers read `bite_force_psi`, which is 0 for every animal on purpose: the site shows newtons from `data/animal-measures.json`. Seven of the eight animals already have a sourced value there (alligator 5,117 N, saltwater crocodile 8,983 N). The black caiman has none and stays blank.
  - Top speed, 8 flags. The bald eagle's 44.7 m/s is a sourced dive speed, and the site lists dives for birds of prey; the flag wanted level flight. Six are blanks where the report found no traceable measurement (camel, camel spider, condor, hippopotamus, mosquito, Nile crocodile), and the suggested figures are the commonly repeated kind the site does not list. The sea lion's 11.2 m/s is the Smithsonian's "up to 25 mph".
  - Lifespan, 9 flags. Each report states its choice: megalodon 46 years is the age of the one fossil with growth bands, and the report says it is not a species maximum; the Bactrian camel's 17.8 is the zoo median life expectancy; the kea's 5 is the wild median; the gyrfalcon's 8 is worked out from adult survival; the colossal squid's 5.2 is kept as a low-confidence estimate. Crow, leopard gecko, alligator snapping turtle and tiger shark are blank because only record ages or unclear averages were found.
  - Size, 3 flags. The clouded leopard's 35 cm shoulder height is inside San Diego Zoo's 25 to 40 cm. The shoebill's length is blank because sources give its standing height. The donkey's 150 kg is a chosen standard-size animal; measured herds in the report average 122 to 292 kg.
  - Text, 3 flags. The hamster "biting through glass" is from the Merck Veterinary Manual. The flying fox's "more than 80 km in a night" is from satellite tracking (Epstein et al. 2009, up to about 87.5 km). The boa constrictor is the South American species; the Central American boa is a separate one.
  - Placeholder strengths and weaknesses, 3 flags (condor, giant squid, lionfish). 102 animals have the same placeholder there and no page shows it; see "Left open".

**The anglerfish.** The entry used to be the humpback anglerfish, an 18 cm fish of about 50 g. The research changed it to Krøyer's deep-sea anglerfish, whose females are commonly 77 cm long, and found no measured weight, so the old 50 g stayed and the engine fought a 77 cm fish at the weight of a mouse. The first pass of this report made it worse: it cut attack and defense (27 and 16 to 12 and 4) because "a 50 g deep-sea fish had nearly the attack of a raccoon". Now the weight is 5.5 kg, an estimate: a trawled fish about 3 feet long weighed about 20 pounds (Bigelow and Schroeder 1953, Fishes of the Gulf of Maine), and scaled to 77 cm that is about 5.5 kg. FishBase's general length-to-weight figures for the body shape give 9.5 kg, and two Irish records that could not be opened point lower, so 5.5 kg is a middle value. Attack and defense are back at the research values, so `data/stat-corrections.json` now lists 99 values for 68 animals: the two rating cuts became one weight. The audit lists the fish as its own case (a soft-bodied ambusher, weaker than active predatory fish of its size). Its power index goes from 17.3 to 27.4, its rank from 336 to 289 of 346 and its tier from F to D; it had a 1% chance against a house cat, a rabbit and a lobster and now has 17%, 74% and 54%. No fight without the anglerfish changes. The weight still shows as "No reliable measurement" on its page, as before, because it is an estimate.

**What a visitor sees.** The Lifestyle line on each animal page says "Social" or "Mostly solitary", and adds "nocturnal": that line changes for 59 animals. The nocturnal and social filters of the search API follow. Habitat lines feed search and the related-animals lists. Diet lists, environment labels and strength notes are in the API data only; no page shows them. The anglerfish's rating, rank, tier, card and matchup pages change, and 47 animals ranked between 289 and 336 move down one place.

**Matchup pages.** A page exists for each animal against its four nearest rivals, so a new rank means new rivals. Six pages are new (the anglerfish against the barn owl, the sloth, the sugar glider and the flying squirrel; emperor scorpion against titan beetle; hercules beetle against betta fish). Five pages published in 4.26.0 would have been dropped (the anglerfish against the betta fish, the dumbo octopus, the hercules beetle, the titan beetle and the goldfish). They are now in `data/matchup-pages-frozen.json`, so they stay at their addresses: 917 pinned pages, 1,647 matchup pages in all.

**Left open.**

- "Varied" is still the habitat of 72 animals, the diet of 67 and the environment of 86, and 102 have placeholder strengths and weaknesses. The check only confirmed values for some. The research reports have a habitat and diet section for every animal, so these could be filled from them in one pass.
- The check did not flag every wrong label. Three that look wrong and were not flagged, so not changed: the Hercules beetle, the gecko (a tokay) and the wallaby (a swamp wallaby) are listed as social.
- The 63 uncertain flags were not looked at again.
- Matchup pages print a weight even where the animal page says "No reliable measurement". Six animals have such a weight (anglerfish, black widow, bullet ant, camel spider, giant centipede, huntsman spider). For the anglerfish the pages said 50 g and now say about 5.5 kg, which is an estimate. The matchup text could call it one.
- 724 matchup pages published since 4.26.0 are not pinned. A rating change that moves an animal's rank can drop some of them or turn an address around, as it would have here. Compare the list of built pages with the live one before a release that changes ratings.
- The size class ("Tiny", "Medium") is an old field with no rule behind it: "Medium" runs from 0.1 g to 1,400 kg. Only the API's size filter reads it.
- The Roblox games read their own copies of this data. Nothing changes there until a copy is refreshed.

## Matchup check, 2026-12-10

A reader of about 300 well-known matchups flagged three groups as soft. Each was checked against published sources. Two led to a correction and one did not. The formula was not touched.

**Moose against the big predators (corrected).** A bull moose came out just ahead of a lion and a grizzly bear, 53% each. Field studies lean the other way by a little. Each adult male grizzly in east central Alaska killed 3.3 to 3.9 adult moose a year, with the highest rates on cows at calving time (Boertje et al. 1988, Canadian Journal of Zoology 66: 2492). In Sweden, brown bears killed 0.8% of collared adult cows a year and no bulls, and only adult male bears succeeded (Dahle et al. 2013, Wildlife Biology 19: 165). No record of a moose killing a bear turned up. So the predator belongs slightly ahead and the fight belongs close. The moose's attack was 2.5 points above its own line in `scripts/audit/archetypes.js` (the deer line plus 6 for the antlers and the front kicks); it is now on it, 69 to 66.

**Komodo dragon against cats, hyena, wolf and chimpanzee (corrected).** The dragon was rated as an 85 kg male, the midpoint of the Guinness figure of 79 to 91 kg. Field work in Komodo National Park gives about 70 kg for males (Laver et al. 2012, PLoS ONE 7(9): e45398, marked animals at ten sites), the Smithsonian National Zoo gives about 70 kg as the typical weight of wild dragons, and the heaviest of the ten captive dragons in a bite-force study weighed 74.77 kg (D'Amore et al. 2011, PLoS ONE 6(10): e26226). The research file now uses 70 kg and says why, so the animal's page says 70 kg too. Attack and defense follow the weight down one point each, 62 to 61 and 44 to 43. Nothing was found on real fights between an adult dragon and a mammal carnivore, so these results stay judgment calls.

**Colossal squid against a bull shark and a bottlenose dolphin (kept).** The squid weighs four times the shark, but what is published describes a slow animal. It needs about 30 g of prey a day and is "an ambush or sit-and-float predator" (Rosa and Seibel 2010, Journal of the Marine Biological Association of the UK 90: 1375). Most of what is known about adults comes from remains: when the Museum of New Zealand Te Papa wrote its account, six of the eight adults reported had come out of the stomachs of whales. No record of a large squid killing a shark or a dolphin turned up, and no source supports rating it higher. The two results stay: the shark at 53% and the dolphin at 59%.

| Matchup, one against one | Before | Now |
|---|---|---|
| Moose vs African Lion | Moose 53% | African Lion 52% |
| Moose vs Grizzly Bear | Moose 53% | Grizzly Bear 52% |
| Moose vs Bengal Tiger | Bengal Tiger 55% | Bengal Tiger 60% |
| Moose vs Siberian Tiger | Siberian Tiger 54% | Siberian Tiger 59% |
| Moose vs Gray Wolf | Moose 96% | Moose 95% |
| Moose vs Elk | Moose 76% | Moose 72% |
| Komodo Dragon vs Leopard | Komodo Dragon 51% | Leopard 56% |
| Komodo Dragon vs Cougar | Cougar 56% | Cougar 63% |
| Komodo Dragon vs Hyena | Hyena 52% | Hyena 59% |
| Komodo Dragon vs Gray Wolf | Komodo Dragon 72% | Komodo Dragon 66% |
| Komodo Dragon vs Chimpanzee | Komodo Dragon 79% | Komodo Dragon 74% |

The audit result is unchanged: no flags, 0 wrong winners of 262, mean error 5.8 points. On the reference list the grizzly against the moose moves from 11 points off to 6. The moose against the elk and the bison against the moose, both judgment rows, move 2 to 4 points further off. Across the whole roster the result changes in 13 matchups, all of them close: none was shown above 55% before and none is above 58% now. In ten the favourite changes sides, two that were draws now have a favourite (the moose against the sawfish, the Komodo dragon against the manatee) and one becomes a draw (the moose against the musk ox). The moose goes from rank 50 to 57 on the power index and the Komodo dragon from 71 to 74; no animal changes tier. Eleven published matchup pages would have dropped out, because a page exists for each animal against its four nearest rivals and the ranks moved. Their addresses are pinned in `data/matchup-pages-frozen.json`, so no published page goes away, and 14 new pages appear.

**Seen on the way, not changed.** Against its own reference list the model leans toward the largest plant-eaters when one of them faces a single big predator: the bison against a grizzly is 21 points above the target, the giraffe against a lion 15, the Cape buffalo against a lion 14, the gaur against a tiger 13. The winner is right in each. Closing that gap is a question for the size weight or for the wild cattle as a group, not for one animal, so it was left for a later pass.

## People in groups, 2026-12-10

The owner tried the live site and ruled that unarmed people were rated too high in groups: twenty men beat a gorilla 77% of the time, and a hundred men won 98%, shown as a decisive win. His ruling: twenty men do not beat a gorilla, and a hundred are not a decisive win.

**What changed** (engine 0.4.1). Two numbers in `data/battle-traits.json` (`crowd.Human`): a group of unarmed people gets 0.55 of the numbers credit (`share`), and loses at most 20 points by it (`most`). The engine reads them in `crowd()`:

    numbers = 10 x ln(count) - the smaller of 20 and 4.5 x ln(count)     for people
    numbers = 10 x ln(count)                                             for every animal

Up to about 85 men the share applies: each extra man adds 0.55 of what an extra wolf adds. Past that the crowd is 20 points short of a pack of the same size, which is a crowd counted at about a seventh of its numbers.

Nothing else in the formula moved. Every one-on-one result is the same, no animal has a share, and groups of animals against one person (rats, bees, ants, piranhas) are unchanged.

**Why a share and not lower ratings.** The Human's one-on-one results are checked against 25 reference rows (dogs, a wolf, a chimpanzee, a kangaroo and so on). Lowering his ratings far enough to fix the group result would have put him behind a coyote one on one. The reason shown on the site: unarmed people have no claws, teeth or horns, and only a few can reach one animal at once, so a crowd of them counts for less than its numbers.

**Where the two numbers come from.** They are a judgment. Nobody has measured this fight. 0.55 puts the even point against a gorilla at about sixty men. One expert view was found and read: Tara Stoinski, head of the Dian Fossey Gorilla Fund, told NPR in May 2025 that a hundred men would likely win, with losses, because they can take turns and tire the gorilla out (https://www.npr.org/2025/05/02/nx-s1-5382391/gorilla-100-men-viral-debate). So a hundred men stay narrow favourites instead of losing.

The 20-point limit is there for the 41 "Human vs" pages, which say how many men it takes. With the share alone an elephant took about 167,000 men and an orca over 200,000. With the limit an elephant takes about 5,500 (it was about 750), a lion or a grizzly about 125 (it was 17), a moose about 120 (17), a gorilla 62 (10) and a wolf 6 (3).

| Fight | Men's chance, 4.31.0 | Men's chance, 4.32.0 |
|---|---|---|
| 3 men vs 1 gorilla | 12.5% | 5.9% |
| 10 men vs 1 gorilla | 51.5% | 15.9% |
| 20 men vs 1 gorilla | 77.1% | 26.3% |
| 50 men vs 1 gorilla | 93.9% | 45.2% |
| 100 men vs 1 gorilla | 98.0% | 63.7% |
| 1,000 men vs 1 gorilla | 99% | 98.8% |
| 20 men vs 1 grizzly bear | 56.9% | 12.3% |
| 100 men vs 1 lion | 95.2% | 41.4% |
| 5 men vs 1 chimpanzee | 81.8% | 57.3% |
| 10 men vs 1 gray wolf | 90.5% | 62.9% |

**Reference rows** (`scripts/audit/reference-matchups.js`). The three gorilla rows that the old rule was tuned to ("100 unarmed men overwhelm one gorilla", "about ten men is where it turns") are replaced by the ruling: a hundred men 50 to 75%, twenty men 5 to 35%, three men 1 to 15%, a thousand men 90 to 99%. The grizzly row ("twenty unarmed men beat a grizzly") now says they do not. The audit: 0 of 33 group rows outside their band, and the one-on-one result is unchanged (0 wrong winners of 262, mean error 5.8 points).

**For a copy of the math elsewhere.** The share and its limit only matter to a copy that includes the Human. The Roblox roster does not.

## Conservation status and texts (December 25, 2026)

- The status of an animal used to be the first IUCN word anywhere in its report. That made the elk "Extinct" (a sentence about the eastern
  elk) and the orca, polar bear, alligator and bald eagle "Endangered" (sentences about U.S. law). 66 of 347 were wrong or missing.
- `data/iucn-status.json` now holds the IUCN Red List category of each species: 283 from Wikidata, 18 set by hand with the reason.
  `node scripts/research/iucn-status.mjs` asks again, then `npm run research:import`. A new animal without an entry gets a status only from
  a sentence of its report that names the IUCN. No status is better than a wrong one.
- The IUCN moved the emperor penguin to Endangered and the southern elephant seal to Vulnerable on April 9, 2026
  (https://iucn.org/press-release/202604/emperor-penguin-and-antarctic-fur-seal-now-endangered-due-climate-change-iucn).
- `lib/reader-text.js` takes sentences that are notes to us ("Production copy should avoid ...", "ABS should reward this ...") out of the
  texts at import. The reports keep them.
- No rating, rank or fight changed.

## Display measurements, December 28

The research import takes the sourced values and labels from `data/animal-measures.json`. The Galapagos tortoise walks at 0.26 km/h according to [San Diego Zoo](https://animals.sandiegozoo.org/animals/galapagos-giant-tortoise). Keep the small value through import so it rounds once to 0.3 km/h or 0.2 mph. The Raven title loses “Speed”.

The fight reads ratings, mass, traits and counts (`js/battle-engine.js`, compareGroups). The daily draw uses the day and fighter pools (`astro/src/lib/extreme-diff.mjs`, deal). Rivals use power and group (`catalog.js`, rivals). The bracket shows measurements as clues but scores fight winners (`bracket.mjs`, play and score). Wrong Size deals by dimensions and scores the scale factor (`wrong-size.mjs`). Both spans keep their original centimetres. Card prices follow tier (`lib/collection.js`, priceOf).

### Frozen comparisons with changed measurements

The 94 paths below follow `/compare/`. All 929 page addresses and titles stay the same. All 929 preview image URLs get a new version because the card renderer is part of their cache key. Explanations of speed or bite can change. All 60,031 one-on-one probabilities matched the previous roster (347 × 346 / 2).

- `blue-whale-vs-hippopotamus`, `blue-whale-vs-humpback-whale`, `blue-whale-vs-mako-shark`, `blue-whale-vs-polar-bear`, `megalodon-vs-blue-whale`
- `bowhead-whale-vs-bengal-tiger`, `bowhead-whale-vs-fin-whale`, `bowhead-whale-vs-hammerhead-shark`, `bowhead-whale-vs-rhinoceros`, `false-killer-whale-vs-bowhead-whale`, `hippopotamus-vs-bowhead-whale`, `mako-shark-vs-bowhead-whale`, `polar-bear-vs-bowhead-whale`, `saltwater-crocodile-vs-bowhead-whale`
- `cheetah-vs-fossa`, `cheetah-vs-giant-panda`, `cheetah-vs-japanese-macaque`, `cheetah-vs-platypus`, `leopard-vs-cheetah`, `rottweiler-vs-cheetah`
- `baboon-vs-coyote`, `coyote-vs-cheetah`, `coyote-vs-platypus`, `coyote-vs-rottweiler`
- `black-necked-spitting-cobra-vs-galapagos-tortoise`, `galapagos-tortoise-vs-alligator-snapping-turtle`, `galapagos-tortoise-vs-eastern-brown-snake`, `galapagos-tortoise-vs-indian-cobra`, `galapagos-tortoise-vs-inland-taipan`, `monitor-lizard-vs-galapagos-tortoise`
- `goldfish-vs-betta-fish`, `goldfish-vs-dumbo-octopus`, `goldfish-vs-syrian-hamster`, `leopard-gecko-vs-goldfish`, `portuguese-man-o-war-vs-goldfish`, `russian-tortoise-vs-goldfish`, `goldfish-vs-anglerfish`
- `deathstalker-scorpion-vs-goliath-birdeater`, `goliath-birdeater-vs-bullet-ant`, `goliath-birdeater-vs-hornet`, `sydney-funnel-web-spider-vs-goliath-birdeater`, `tarantula-hawk-vs-goliath-birdeater`
- `african-elephant-vs-great-white-shark`, `great-white-shark-vs-asian-elephant`, `great-white-shark-vs-blue-whale`, `great-white-shark-vs-hammerhead-shark`, `great-white-shark-vs-humpback-whale`, `great-white-shark-vs-saltwater-crocodile`, `great-white-shark-vs-tiger-shark`, `megalodon-vs-great-white-shark`, `orca-vs-great-white-shark`, `sperm-whale-vs-great-white-shark`
- `naked-mole-rat-vs-greyhound`, `raccoon-vs-greyhound`, `spider-monkey-vs-greyhound`
- `cassowary-vs-gyrfalcon`, `gyrfalcon-vs-emperor-penguin`, `gyrfalcon-vs-golden-eagle`, `gyrfalcon-vs-martial-eagle`, `secretary-bird-vs-gyrfalcon`, `snowy-owl-vs-gyrfalcon`
- `african-elephant-vs-humpback-whale`, `asian-elephant-vs-humpback-whale`, `humpback-whale-vs-false-killer-whale`, `humpback-whale-vs-hippopotamus`, `humpback-whale-vs-polar-bear`
- `grizzly-bear-vs-hyena`, `hyena-vs-african-lion`, `hyena-vs-african-wild-dog`, `hyena-vs-camel`, `hyena-vs-gray-wolf`, `hyena-vs-oryx`, `hyena-vs-snow-leopard`, `jaguar-vs-hyena`
- `jackal-vs-greyhound`, `naked-mole-rat-vs-jackal`, `raccoon-vs-jackal`, `spider-monkey-vs-jackal`
- `coconut-crab-vs-monarch-butterfly`, `dragonfly-vs-monarch-butterfly`, `flying-squirrel-vs-monarch-butterfly`, `monarch-butterfly-vs-goblin-shark`, `monarch-butterfly-vs-nautilus`
- `cassowary-vs-peregrine-falcon`, `peregrine-falcon-vs-gyrfalcon`, `peregrine-falcon-vs-snowy-owl`, `secretary-bird-vs-peregrine-falcon`
- `bald-eagle-vs-raven`, `great-horned-owl-vs-raven`, `raven-vs-bearded-vulture`, `raven-vs-cuttlefish`, `raven-vs-pelican`, `raven-vs-snapping-turtle`, `raven-vs-vulture`
