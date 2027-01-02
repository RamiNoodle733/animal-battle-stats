# Block B, list rows 200 through 349

All 150 profiles are drafts. The 496 aliases were checked against the 347 existing names and their aliases, the 650 proposed names, the first 40 aliases and each other. Check the combined aliases again at import.

## Evidence and choices

- Of 393 populated measurements, 300 point to an article revision and heading, seven to a Wikidata statement, and 86 to memory. The remaining 657 fields are null with reasons.
- The 86 estimates are 48 masses, 36 lengths and two heights. Another 20 measurements have a source and a caveat. In all, 77 animals have at least one unsure field.
- Fifteen use estimates for every populated measurement. The cache lacked a usable adult pair or gave only limits, young animals, other species or different dimensions.
- These are Cookiecutter shark, Spider crab, Hermit crab, Smooth stingray, Coral snake, Mussel, Skink, Giant golden-crowned flying fox, Elephant shrew, Turbot, Nurse shark, Water deer, Pistol shrimp, Triggerfish and Skate.
- Sex-specific Wikidata masses cover Dik-dik, Muscovy duck, Rook, Little penguin, White-tailed eagle and Black swan. Common buzzard uses Wikidata life expectancy. The cache has statement IDs but no Wikidata revision IDs.
- Preferred larger-sex means, then adult ranges. Where sex was pooled I kept the pooled figures. Avoided assigning general cat measurements to Scottish Fold or another tree-kangaroo's length to Goodfellow's.
- Removed tail allowances for Red wolf, Mule deer, Gray fox, American marten, Black-footed ferret and Numbat. The last three are particularly approximate. Seals and whales use the stated adult body length.
- Tarsier has an unusually short reported body for its height. Sika deer uses the metric length range because 95 cm is about 37.4 inches, though the article prints 35. Rook male mass conflicts with the article range.
- Pike uses a nearby length-to-mass example. Walleye uses the paired 50 cm example. Flounder has competing lengths of 30 and 50 cm. Blue parrotfish mass looks high beside its stated length range.
- Used the offshore female mean for Bryde's whale, a seasonal male midpoint for Gentoo penguin and the newer adult male mean for African forest elephant. The older elephant estimate is much larger.
- Captive lifespans are labeled for Amazon river dolphin, Sika deer and Jungle cat. Fruit fly uses laboratory conditions. Neither breeding age nor a longevity record stands in for a typical lifespan.
- All 22 speeds have sources. They mix travel, flight and bursts as labeled. The mackerel article explicitly identifies Wahoo for the 78 km/h burst. No generic sengi speed was used for Elephant shrew.
- Mugger crocodile has the only force, 7,295 N on a 207 kg animal. No pressure conversion. The Chinese alligator sample weighed 12 to 15 kg against our adult midpoint of 40.5 kg.
- Kept the shortlist photo references, including 36 empty ones. Photo matching and production import are outside this block.

## Predictions and replay

- Saved bets.json before using the engine. Thirty expected wins and thirty expected losses used 60 different additions. The neutral engine agreed with 58 of 60.
- African forest elephant vs Hippopotamus, expected win, got loss at 40%. I overestimated the size advantage. At 2,000 vs 1,800 kg the hippo has higher attack and defense. The bet was weak given the disagreement on elephant mass.
- Earthworm vs Ladybug, expected loss, got win at 99%. The worm has zero attack but its estimated 5 g is 125 times the site's 0.04 g. The mass bonus and insect proxy can reward a passive animal. Poor comparison and a shared model issue.
- Used check.mjs in memory with the block offset, row and pair counts, and these fixtures. Suppressed its shared report writes. All 18 ratings repeated exactly in bounds. All 305 reference probabilities and the pinned opening sequence matched.
- Across 63,225 neutral pairings involving additions, 20 fell at least eight weighted points from nearby existing animals. Venom and large predatory fish led the high side. Muskrat, Vicuña and Olm led the low side.
- Offline close-win answers rose from 783 to 1,033 over 208 opponent and arena pairs. Of those, 136 gained answers and none lost any. This does not measure actual return visits or rejected guesses.
- Repository ESLint passed. A separate data check covered the JSON, unit conversions, source headings, name conflicts, word limits and original descriptions. It caught and fixed a Sika deer age initially placed under pressure.

## Ranking review and shared decisions

- Reviewed both ends of weight and all six ratings and twelve subratings, ten entries at each end. Changed inputs only and regenerated every score with the selected relatives method.
- Jungle cat and Iberian lynx use ordinary ambush movement like the existing small cats. Agility fell from 100 and 99.5 to 87.9 and 86.3, below Cheetah at 97. Gentoo penguin uses ordinary swimming with its dive and recorded burst.
- Removed a second shelter bonus from burrowers and Woodlouse. Removed the specialized adhesion code from Slug. Numbat now follows Anteater and lost the shelter bonus, moving special from 92.8 to 62.2.
- Removed team fighting from Crab-eating macaque and tool use from Rook. Troop vigilance and ordinary bill probing do not justify those bonuses. Intelligence fell from 99.9 to 92.8 and 96.9 to 80 respectively.
- The ruler lacks a slow, soft-bodied ground animal. Earthworm and Slug still get 74.3 and 71.6 special from the insect model despite speed scores of zero. Consider common limits for that build.
- Sand dollar borrows the bivalve ceilings for a passive, buried feeder. Cone snail borrows the venomous invertebrate plan with a shell. Pistol shrimp uses the club code for a pressure pulse. These are combat approximations.
- Sprint can outrank measured speed. Dik-dik gets speed 92 at 42 km/h against the site's Greyhound at 86 for 72 km/h and Onager at 76.4 for 67 km/h. Review the sprint bonus across small runners.
- Check the site's Naked Mole Rat at 96 special beside Vole at 77.9. The site's Tuna at 32 attack also looks low beside Atlantic bluefin at 40.8, though they differ in species and mass.
- Amazon river dolphin at 64.5 intelligence is far below the site's Bottlenose Dolphin at 94. Check whether slow swimming penalizes cognition on other river dolphins. No shared code or existing animal was edited.
