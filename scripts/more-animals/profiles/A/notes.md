# Block A, rows 0 through 199

## Offline checks
- The 60 neutral predictions in bets.json were fixed before play, with 30 wins and 30 losses against the existing roster. All 60 agreed. In 20 pairs the heavier animal was at most twice the weight of the lighter one. The other 40 test clear favorites across larger gaps.
- Used the shared check.mjs in memory with this folder's data, adjusted counts, the 60 fixtures and file outputs disabled. The same 200 inputs reproduced all 3,600 ratings within 0 to 100. All 305 reference probabilities stayed identical.
- The engine evaluated 89,300 pairs involving additions. For the first 200 Extreme Diff tests, close winning answers went from 762 to 1,028. 137 gained options and none lost any. This simulation cannot measure return visits.
- All 793 alternate names were checked against the 347 current animals and their aliases, all 650 proposed names and the other three blocks' saved aliases. No normalized conflicts remained.
- The repository lint command passed. The additional JSON checks covered all 200 identities, profile fields, word limits, unique descriptions, source links, sentence positions, first-40 codes and two fresh scoring runs.

## Measurements and uncertainty
- Of 533 populated measurements, 365 use Wikipedia revisions with section and zero-based cached sentence index. Another 19 use Wikidata items and properties, flagged unsure because item revisions were not supplied. All blank fields have reasons.
- 149 estimates are marked memory and unsure, comprising 81 weights, 63 lengths and five heights. A checked article only documents the gap. Across all fields, 140 animals have at least one uncertainty. No estimated speeds or bites.
- No bite pressures. The one force is 4,355 N in a 3.2 m American crocodile weighing 164 kg. This is a measured example, not an estimate scaled to the heavier profile.
- Used male breed standards where available and pooled breed figures where necessary. Kept the Holstein cow, worker insects and adult moth wingspans. Silkworm is the adult domestic silk moth. Mass for Tardigrade is an order-of-magnitude estimate. Its article redirected to a different species.
- UK breed cohorts take priority where studies disagree. The Ragdoll figure uses the recent large UK cohort's median. Adult-only insect lifetimes, captive values and regional samples are labeled in the sources.
- Subtracted tails for Deer, Raccoon dog, Groundhog, Kinkajou and Canada lynx. Squirrel now uses head and body. Newt now uses the larger male. Sandhill crane uses the greater subspecies length with an abbreviated section label.
- The least certain pairs are Coral and Sponge (colony or wet size), Oyster (market mass and mature shell interval), Dugong (very wide adult interval), Arctic char (market mass), and Burmese python (two nearby captive female weights).
- Catfish length comes from the article's mass relation. Mink uses the printed metric winter range, whose midpoint is 2.29 lb versus 2 lb from the rounded imperial range. The Labrador male lower bound in this revision matches its female lower bound.
- Speeds include 14 documented gaits or conditions. For example, Horse is a gallop, Cod is a mean swim and Canada lynx is a foraging pace. They do not all describe maximum effort. I omitted isolated sprint records, disputed speeds and upper bounds.

## Review of the highest and lowest ten by weight and all 18 ratings
- I kept the original 40 plans, equipment, movement and arena codes. I changed only physical inputs and text for those rows. Every rating is the output of the common ruler.
- Coral inherited 71.7 weaponry from jellyfish. I used the no-pursuit limits for attached Coral and Sea anemone. These limits also keep Starfish and Sea urchin from inheriting the movement of armored mammals.
- The bivalve plan is a functional proxy for very slow or fixed invertebrates. It also covers Barnacle, Sponge, Sea cucumber, Abalone and Snail. It suppresses local stings, Starfish prying and the escape swim of Scallop. A separate bottom-dweller rule would help.
- Channel catfish uses the small spiny fish build. Its locking barbs count once as a defensive weapon. Counting them again as body protection had pushed special to 100. It now scores 71.
- Shrimp swims and hides in sand, so I changed burrowing to ordinary movement. Its speed subrating is still 1.7, below Snail at 1.9. Neither has a measured speed. The model needs a separate tail-flip escape input.
- Intelligence remains too high for Pigeon (76.8) and Nightjar (77.4) against Dog (64.2) and Border Collie (62.1). The small bird plan includes corvids and parrots. Keep the frozen Pigeon codes and separate these groups in the common fit.
- Other shared-rule concerns are the very high special ratings for Ray (97.4) and Millipede (95.1), Pupfish leading ferocity at 74.1, and Kestrel reaching 100 senses when hovering. These are scores, not physical measurements.
- The garter snake uses the non-viper snake build with mild bite and musk. It gets no constriction weapon. Tardigrade lies three orders of magnitude below the lightest old animal by weight. Many tiny animals hit zero on power or protection.

## Existing roster to recheck
- House Cat at 76 cm and Maine Coon at 90 cm look like total lengths alongside the 50 cm head-and-body length of Ragdoll. Check the tail convention before comparing lengths.
- Army Ant weighs over three times as much as the garden worker but has 1.8 attack against 4 and 24 special against 58.9. Recheck its group defense and the chemical bonus on garden ants together.
- Goose scores 25 attack and 20 defense at 3.5 kg versus Canada goose at 21 and 16.4 at 3.9 kg. The legacy Goose and the new one both use beak and navigation. Check for a wing-strike difference before changing either.
- Bison has 73 speed at 900 kg against European bison's 50.2 at 634 kg. The first has a measured speed input and the second lacks one. This is a missing-data warning, not evidence of a real gap.
