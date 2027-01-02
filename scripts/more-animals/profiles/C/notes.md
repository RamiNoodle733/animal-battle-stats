# Block C, rows 350 through 499
## Evidence and limits
- The 150 rows use the species and identifiers in list.json. Each source index is zero-based within the indicated article's sentences in cached shards 8 to 10.
- Of 371 populated measurements, 292 come from Wikipedia revisions and two from Wikidata mass statements. The remaining 77 are estimates flagged unsure, comprising 49 weights and 28 lengths across 62 animals.
- Both dimensions are estimates for Yellowfin tuna, Giant clam, Milkfish, Wild Bactrian camel, Blobfish, Frilled shark, Spiny dogfish and Carpenter bee.
- The same applies to Star-nosed mole, Giant grouper, Perch, Common octopus, Leafcutter ant, Oscar and Japanese giant salamander. A checked_article beside memory records where I looked, never proof of the estimate.
- In total 86 profiles have an uncertain input, including conflicting, approximate, captive or context-specific numbers. All 679 empty measurements have reasons. No usable bite pressure or force was found.
- Eleven have no directly sourced numeric field at all. These are Giant clam, Milkfish, Blobfish, Frilled shark, Carpenter bee, Star-nosed mole, Giant grouper, Perch, Leafcutter ant, Oscar and Japanese giant salamander.
- The 11 speeds are documented. Escape bursts, routine swimming, level flight and tracking estimates are labeled separately in the source notes. A kangaroo record, a young fox, a marlin model and a swift maximum were excluded.
- I compared 228 values with the second units in their sentences. Whole-pound rounding affects the macaw, whole feet the Ganges dolphin, and whole mph the chickadee and Arctic hare. Kept the metric numbers.
- Long-tailed weasel sources disagree on length and mass. I used the explicit body range and 85 to 267 g, though 9 oz is about 255 g. Both values are flagged.
- Cricket is the male European field cricket at 19 to 23 mm. The short extract instead measured sports equipment. The typed species article supplies the length.
- For the two orangutans, standing height stays separate from estimated head and body length. The Sumatran male mass comes from the adult 50 to 90 kg band.
- I subtracted tails for Snowshoe hare, Pademelon, White-nosed coati and Cottontail. The jackrabbit's rough length has no tail breakdown. Giant grouper standard length and Skipjack fork length were excluded from total lengths.
- Kangaroo rat uses the 115.5 g desert species statement, consistent with the article's adult lower bound. Cottontail uses the female 1.244 kg statement over the pooled 1.2 kg mean.
- Dungeness crab has competing lifespan claims of 5 and 8 to 13 years. Ringed seal has 40 and 25 to 30. I kept the explicit age paired with ordinary size for the crab and the explicit mean for the seal, both flagged.
- Little owl uses the estimated population mean of 3 years. Gannet's 17 years are after maturity. The marsh fiddler's estimate includes its first year plus 12 to 18 months as an adult.
- Review African rock python mass and Argali mass first. The article's 55 to 65 kg band may describe heavy pythons. The 97 to 328 kg ram span covers very different populations.
- Images follow the list unchanged. 61 have no image. Swift, Pademelon, Hognose snake and Squirrel monkey have a photo ID different from the species article's item. Image content was not checked.

## Fights and rankings
- bets.json fixed 30 wins and 30 losses before the first engine run. All opponents are from the original 347. In 29 pairs the larger animal weighs at most three times the smaller one.
- Only initial miss, Wild Bactrian camel vs Siberian Tiger. Expected a loss, got a 55% camel win. I had given the camel biting and extra hide protection despite both existing camels using a kick with no armor.
- Corrected the equipment to kick and retained sustained travel, the 550 kg estimate and the same opponent. Camel now loses at 36%. The existing Bactrian Camel also gets 36%. A close prediction is sensitive to that mass estimate.
- The final run matched 60 of 60. The block adaptation of check.mjs ran in memory with shared output writes disabled. All 305 reference probabilities, daily sequences and original answer sets held.
- Across 63,225 neutral pairs involving C, 20 profiles differed from the nearby old-weight median by at least eight weighted points. Largest differences were Giant clam at -28 and Spiny dogfish at +15.6.
- On the checker's first 200 opponents, close wins rose from 762 to 990. 128 gained answers and none lost any. This is offline coverage, without a measurement of returning players.
- Reviewed both ends, ten each, of mass, all six ratings and all twelve subratings. No final score was edited. The heaviest animals are whales and the lightest are ant workers.
- Arctic tern remains social. I removed team because repeated nest defense dives do not establish coordinated fighting. Intelligence fell from 81.8 to 75.2, still above the first batch's Dog at 64.2.
- Spiny lobster now uses its rigid plates and shelter as its primary defenses. Treating antennae like a full set of defensive spines had given 97.2 special. It now gets 76.
- Argali now uses ordinary movement for open mountain slopes. The climbing bonus had put a 212.5 kg ram at 81.1 agility. It now gets 72.7, near the site's Bighorn Sheep at 74.

## Shared scoring issues for the owner
- Missing speeds make Aldabra giant tortoise and African spurred tortoise score 28.8 and 24.7 for speed, above Wood mouse at 19.8. The two existing land tortoises score 3. Consider a land tortoise limit for inferred speed.
- Sea snail uses the slow shelled bivalve limits as a proxy. A periwinkle is a grazing gastropod. Giant clam is stationary and crawl is only the closest ground movement available. Both get speed 2 and attack 0.
- Spiny dogfish and Horned lizard reach 100 special from spines plus sensing or concealment. Blue tang gets 97 with spines and refuge. The site's Blue-Ringed Octopus gets 96. Review the combined bonuses.
- Puff adder reaches 100 special with venom and concealment. American kestrel reaches 99.2 agility and 100 senses with hovering. Compare those ceilings across venom users and hovering birds.
- Sumatran orangutan gets 95 intelligence against Tapanuli's 80.9. Only the former got tools. A missing tool-use code should not automatically imply a gap that large between close relatives.
- The site's Orangutan lists zero length. Anaconda and Green Anaconda both list Eunectes murinus at 450 cm and 50 kg, yet their speed scores are 45 and 34. Review these before using them as separate anchors.
- Checked 455 aliases against the site, all 650 names, the first 40 profiles and this block. Also found no overlap with the 150 B and 60 D rows available during the check. Recheck all four together at assembly.
