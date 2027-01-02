# How to reproduce the review

Run these from the repo root, one at a time, with Node 24. The scripts read the site files and write only in this folder.

1. `node scripts/more-animals/list.mjs` rebuilds the shortlist and both word audits.
2. `node scripts/more-animals/ruler.mjs` refits each fold and writes the validation and held-out scores.
3. `node scripts/more-animals/check.mjs` checks the stored profiles against fresh scores, replays the original references and runs the fight comparisons. After changing a shared rule or input, use `--rate` on that command once to refresh the profile scores, then check without the flag.

## What the fit says

The 347 folds each hide one animal's entire vector of 18 ratings. The smallest mean absolute error on the six headline ratings decides the method **before** using any of the 400 fight expectations. The winner transfers the residuals of six close comparisons. It gains 0.32 points over the formula alone and 0.06 over a half correction. The half correction narrowly wins on the secondary ratings. We keep one rule for both.

| Model | Attack | Defense | Agility | Stamina | Intelligence | Special | Mean | Sub-rating mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Formula | 4.66 | 3.56 | 8.01 | 7.21 | 6.66 | 7.67 | 6.29 | 6.86 |
| Half correction | 4.29 | 3.33 | 7.62 | 7.12 | 6.43 | 7.39 | 6.03 | 6.64 |
| Six comparisons | 4.13 | 3.22 | 7.53 | 7.21 | 6.36 | 7.39 | 5.97 | 6.66 |

Each column is a separate ridge regression on log mass with bends at 0.01, 1, 100 and 10,000 kg, log speed when recorded, a missing-speed indicator, arena levels, group behavior, activity and the categories below. The 231 unrecorded speeds are not treated as stationary animals. Use the roster's body-plan membership only. No personal audit offsets are imported. Sub-ratings use the same predictors, never the known headline scores.

For each target subtract the table points before fitting. Learn the remaining patterns, including differences between equipment groups. Measure distances on the physical inputs in `ruler.mjs`. Weight each neighbor's training residual by the inverse square of distance plus 0.35, normalized across all six. Add the weighted correction and the target's table points once, apply structural ceilings and bound to 0 through 100. The three editorial comparisons in list.json help with research. They do not choose the six statistical neighbors.

The held-out signed error slopes are −0.04, −0.13, +0.11, +0.13, +0.21 and +0.08 points per tenfold increase in mass, in table order. The guard is an absolute slope below 0.5. It tests a sustained trend. Individual bands still miss. See `validation.json` for each band [10^power, 10^(power+1)) kg, with positive bias meaning the estimate is higher. Special averages 5.61 too low at 1 to 10 g. The very lightest and heaviest bands have just one animal each. The mosquito's stamina error alone is +22. The validation measures agreement with editorial scores, including existing twins and breeds. It cannot establish biological accuracy.

## Assigning the inputs

- Use a healthy adult of the larger sex where known. The explicit Cow is a female dairy animal, distinct from Fighting Bull. Workers represent the fighting castes of Ant and Bee. Mule is a hybrid. The specimen field identifies the part measured. Wingspan for adult butterflies and moths, shell width for blue crabs and shell length for painted turtles follow the site's use of characteristic dimensions.
- Choose the documented build from the group in `scripts/audit/archetypes.js` with the same anatomy and way of feeding. For example, plankton-feeding sharks go with gentle giants. A buried, jawless clam has no comparable fighter in the 347. Use the bivalve limits in `traits.mjs` for that build. These ceilings are editorial extrapolations.
- Set **one** primary weapon, protection and mechanism in that order. Use the contact surface actually used, such as talons for grasping raptors or a beak for pecking birds. Use sting for a stinger or a defensive barb, mild for limited local envenomation, strong for a medically significant bite with lower typical systemic danger, severe for a potentially rapidly disabling systemic bite. Use toxin for passive poisonous skin. Never stack a bite bonus on a venom or constriction bonus. Missing protection or mechanism means none.
- Use one movement code. Classify sustained travel as cruise, a short high-speed chase as sprint, habitual branch travel as climb and digging as burrow. Flight is for regular fliers. A largely ground-bound bird with brief flights keeps ordinary. The deep-water level measures fighting ability, so retrievers follow all eight existing breeds. Team means coordinated fighting, separate from social life.
- The 40 have their input codes frozen in `first-40.json`. With identical records the rerun tolerance is zero, stricter than three points. Independent biological classification by two people was not measured. When evidence changes, change the input or common table, never a final score or opponent.

## Evidence limits

This is an offline review packet. Every numeric physical fact is marked unsure, including recalled reference pages and breed standards. Named references are leads for checking the representative value. No page was fetched. Of 124 numeric fields, 79 are from memory alone. Forty weights and lengths, nine heights, three speeds and 32 lifespans are populated. Unknowns remain null with reasons. There is no supported bite pressure or force for these profiles in the local material. Size bands, terrain, class, sub-ratings and odds are game decisions.

The shortlist contains 480 credited title images. Only 413 match the selected representatives by index or credit filename, including 32 of the first 40. Check pictures against the species before publication. The small pictures are not cutouts. This packet does not claim the full research reports, five verified sources per species or cutout photos required for import.

The 400 expectations in `expectations.txt` were fixed before running the engine. They are editorial controls, frequently involving large differences in size. They do not validate every close result. A separate review caught retrievers qualifying in deep water and a buried clam inheriting active pursuit and offensive ability. The dog rule now matches the original breeds and the bivalve rule gives no active attack. No pair-specific bonus was added. The high and low flags in `results.md` are driven by venom in the three snakes, passive filtering in Clam and Megamouth shark, and little direct offense in Newt and Stick insect. Existing scores are untouched.
