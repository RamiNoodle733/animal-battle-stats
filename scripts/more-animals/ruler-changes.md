# One ruler for the 733 additions

Rebuild offline with `node scripts/more-animals/assemble.mjs`. Run `node scripts/more-animals/check.mjs --verify` for the frozen part-one packet. The 347 reference profiles and battle engine are unchanged.

## What moved

Against the five drafts, 433 animals changed at least one headline rating and 712 changed speed. Each rule counts animals changed at that step, including intermediate changes. The overall row uses final ratings. The examples give the ten largest moves per row, at most one per animal.

| Rule | Animals | Largest changes, before to after |
|---|---:|---|
| Overall | 730 | Dik-dik speed 92 → 41, Nudibranch special 83.9 → 35, Sea Hare special 82.7 → 35, Earthworm special 74.3 → 35, Slug special 71.6 → 35, Amazon river dolphin speed 19.6 → 55, Cockroach speed 56.2 → 22, Shrimp speed 1.7 → 35, Sea Angel maneuverability 41 → 8, Dusky shark speed 37.6 → 70 |
| Reviewed inputs | 2 | Amazon river dolphin agility 45.9 → 70, Baird's beaked whale ferocity 61.8 → 44.6 |
| Travel records | 34 | Dusky shark speed 37.6 → 62, Cod speed 25.3 → 47.3, Loon speed 81.7 → 62.6, Earthworm speed 0 → 18.4, Canada lynx speed 41.8 → 58.9, Starling speed 72.2 → 56.5, Loggerhead sea turtle speed 25 → 40.6, Northern gannet speed 80.9 → 66.6, Megamouth shark speed 9.6 → 23.3, Blue shark speed 45.1 → 58.3 |
| Gait and turning | 119 | Earthworm agility 53.2 → 8, Sea Hare maneuverability 48.1 → 8, Nudibranch maneuverability 47.1 → 8, Sea Angel maneuverability 41 → 8, Tardigrade maneuverability 38.9 → 8, Japanese flying squid maneuverability 100 → 70, Longfin inshore squid maneuverability 95.6 → 70, Cone snail agility 31.8 → 8, Bigfin reef squid maneuverability 93 → 70, Caribbean reef squid maneuverability 92.3 → 70 |
| Measured speed | 17 | Dik-dik speed 92 → 41, Reef manta ray speed 63.3 → 34, Jungle cat speed 67.3 → 40, Irrawaddy dolphin speed 58.7 → 34, Cottontail speed 54.1 → 31, Sei whale speed 64.5 → 82.6, Onager speed 76.4 → 60, Hare speed 76.1 → 60, Chamois speed 69.8 → 55, Wahoo speed 77.9 → 92.6 |
| Build and weight | 695 | Cockroach speed 56.2 → 22, Shrimp speed 1.7 → 35, Drill speed 21.5 → 49, Sambar deer speed 37.6 → 65, Patagonian mara speed 69 → 42, Lizard speed 9.7 → 36.5, Jumbo Dragonfly speed 62.8 → 36, Slow worm speed 7.4 → 34, Grass Lizard speed 10.2 → 36.5, Hawaiian bobtail squid speed 11.4 → 37.5 |
| Equipment | 136 | Adder special 100 → 93, Puff adder special 100 → 93, Horned lizard special 100 → 93, Smooth stingray special 89 → 83, Spotted eagle ray special 93.9 → 87.9, Giant freshwater stingray special 89 → 83, Cownose ray special 93.8 → 87.8, Bluespotted ribbontail ray special 95 → 89, Ray special 97.4 → 91.9, Spiny dogfish special 100 → 94.5 |
| Passive bodies | 20 | Nudibranch special 83.9 → 35, Sea Hare special 82.7 → 35, Earthworm senses 72.2 → 30, Slug special 71.6 → 35, Sponge special 52 → 35, Sea urchin special 52 → 35, Sea cucumber special 52 → 35, Starfish special 50.5 → 35, Clam special 48 → 35, Barnacle special 48 → 35 |
| Minds and waterfowl | 120 | Spider crab tactics 51.4 → 25, Crab tactics 51.1 → 25, Bigfin reef squid intelligence 84.9 → 60, Spiny lobster intelligence 49 → 25, Australian magpie intelligence 82.4 → 60, Caribbean reef squid intelligence 79.5 → 60, Hill Myna intelligence 79.2 → 60, Blue jay intelligence 79.1 → 60, Longfin inshore squid intelligence 77.5 → 60, Nightjar intelligence 77.4 → 60 |
| Class ceilings | 16 | Chinese giant salamander attack 37.9 → 14, Giant clam defense 62.4 → 44, Japanese giant salamander attack 27 → 14, Japanese flying squid endurance 72 → 60, Joro Spider endurance 52.2 → 42, Horned Frog tactics 42.3 → 36, Goliath frog attack 19.6 → 14, Cone snail abilities 96 → 91, Sei whale endurance 99.4 → 96, Longfin inshore squid endurance 63.1 → 60 |
| Relatives | 129 | Trout stamina 49.8 → 73.2, Puff adder agility 79 → 60, European polecat special 87.7 → 69, Asiatic black bear stamina 59.6 → 76, African forest elephant intelligence 67.2 → 83, Rook stamina 61.2 → 75, Amazonian manatee stamina 54.1 → 66, Tapanuli orangutan intelligence 80.9 → 91, African manatee intelligence 43.1 → 53, Black-footed ferret agility 68.4 → 78 |
| Farm animals | 3 | Cow attack 65.7 → 47.3, Sheep weaponry 52.6 → 37.9, Goat ferocity 49 → 35.3 |

- **Reviewed inputs** The Amazon river dolphin record describes travel and explicitly notes tight turns. It uses ordinary swimming. Baird’s beaked whale draws in prey by suction. The profile documents scraping, so it no longer gets a gripping bite.
- **Travel records** Use the missing-speed fit for non-peak records in all 18 columns. Retain the value, original units and citation. Only a recorded run, pursuit, burst or escape qualifies here.
- **Gait and turning** Use ordinary turns for sprint, cruise and glide. Cruise keeps its endurance and gliding uses the navigation stamina allowance. Limit hovering to the best turns and senses of its own plan. Limit squid turns to the best existing squid. Very slow bodies get at most 8 agility and no pursuit attack without a weapon.
- **Measured speed** Convert m/s to km/h. Fit a separate saturating curve per medium. Keep the score at or below the lowest positive speed score of any faster old animal in that medium. Apply no build or sprint bonus.
- **Build and weight** Use the median of up to six old speeds nearest in log mass in the same medium and body plan. Separate eels and armored fish from other predatory fish, and slow swimmers from pursuit swimmers. Prefer a matching gait with three or more examples. Exclude sprinters for ordinary movers when at least three other peers remain. If the plan is absent, use the medium and gait. Land tortoises stop at 5 and the very slow invertebrates use the existing bivalve limit of 2.
- **Equipment** Remove the shell bonus from special and abilities, keeping its defense. Sort positive weapon, protection and mechanism bonuses by size and add the first in full, the second at half and the third at one quarter. Apply the discount even to a previously saturated score.
- **Passive bodies** Unarmed soft or stationary feeders use at most 35 special and abilities. Apply the existing bivalve limits to their senses and cognition. A venomous cone snail keeps its weapon.
- **Minds and waterfowl** Limit non-parrot and non-crow birds to 60 intelligence, crabs and lobsters to 25, and squid to the highest old squid. Keep insects and arachnids inside their own observed ranges. Waterfowl get within four stamina points of Goose.
- **Class ceilings** Cap each headline at the old maximum for its type. With fewer than five references use the global maximum less five. Bound secondary ratings by the roster, and turns, endurance, tactics, senses and abilities by their class when represented.
- **Relatives** Use the old genus as a guide. Old scores can conflict, so fall back to their median when the intervals do not intersect. Enforce a spread of 5 for intelligence and 12 for other headlines between new relatives, breeds included. Only attack and defense can spread further and only at a twofold or greater mass difference. Move the corresponding secondary rating with its headline.
- **Farm animals** Cow, sheep and goat are bred for milk, meat and wool. Lower attack to 0.72 and defense to 0.84 of their wild relatives, the step between our own Llama and a Red Deer or Reindeer of its weight.

## Readings and uncertainty

18 of 52 recorded speeds qualify. The rest retain their evidence but use the build median. 459 profiles flag at least one uncertain input. 311 masses are estimates.

The old data store m/s. For each medium fit 100 × (1 − exp(−k × km/h)) using the median k implied by individual measurements. The fitted curve resists outliers. The separate faster-animal ceiling can flatten it. Nine old speed scores are zero, including Musk Ox with a recorded pace. Zero scores provide no usable rating anchor.

| Medium | Usable pairs | k |
|---|---:|---:|
| run | 62 | 0.021308 |
| fly | 17 | 0.015095 |
| swim | 31 | 0.033297 |
| crawl | 5 | 0.029655 |

The fixed dogs already range from 55 to 70 intelligence across breeds, and Goose has 67 against the new bird limit of 60. The new relatives must agree with one another. Slow worm is a lizard and Silkworm represents an adult moth. Neither uses the passive worm limits.

The shortlist supplied the order. All 1080 titles were reserved first. Existing aliases were retained, then new aliases were assigned in list order. 2260 new aliases remain. 8 claims dropped.
- pond turtle stays with Pond Turtle and was removed from Turtle.
- Adélie penguin stays with Adelie Penguin and was removed from Penguin.
- moon jellyfish stays with Moon Jellyfish and was removed from Jellyfish.
- cabbage white stays with Cabbage White and was removed from Butterfly.
- bushbaby stays with Bushbaby and was removed from Galago.
- Pill bug stays with Pill Bug and was removed from Woodlouse.
- Great hornbill stays with Great Hornbill and was removed from Hornbill.
- Small-clawed otter stays with Small-clawed Otter and was removed from Asian small-clawed otter.

## Fight replay

A through D matched 237/240 (A 60/60, B 58/60, C 60/60, D 59/60). The extra set matched 29/30. Japan matched 40/40. All bets were saved before play. The five close predictions below show the first animal’s win probability.

- Porbeagle vs Salmon shark 45%, expected loss, got loss.
- Grey seal vs Crabeater seal 53%, expected win, got win.
- Baird's tapir vs Malayan tapir 39%, expected loss, got loss.
- Sheep vs Dall sheep 28%, expected win, got loss.
- Coho salmon vs Sockeye salmon 45%, expected loss, got loss.

The original 40 matched 400/400 on the first fit, 400/400 when rescored and 400/400 with the revised inputs. All 305 reference probabilities, both opponent pools and the first 16 daily lineups matched the pinned values.

### Misses

- African forest elephant vs Hippopotamus expected win, got loss at 43%. The 2,000 kg profile has little mass advantage over the 1,800 kg hippo and lower attack and defense.
- Earthworm vs Ladybug expected loss, got win at 94%. The estimated 5 g worm is 125 times the 0.04 g ladybug. The unchanged engine still rewards that mass even at zero attack.
- Golden lion tamarin vs Barn Owl expected loss, got win at 66%. The 620 g primate outweighs the 350 g owl, and neutral fights give the owl no surprise attack.
- Sheep vs Dall sheep expected win, got loss at 28%. Review this pairing.

### Winner changes from the four drafts

The 240 earlier bets changed winner 0 times. Set E compares the 30 extra bets using the drafts and the final ruler.

- Set E, Grey seal vs Crabeater seal 47% → 53%. The speed observation did not qualify as a peak. Crabeater seal changed most on defense (52.4 → 48.8) and stamina (83.7 → 78.1).
- Set E, Sheep vs Dall sheep 57% → 28%. Sheep changed most on attack (45.6 → 32.8) and defense (40.7 → 34.2).

### Daily opponents

| Set | Matchups | Old close wins | Combined | Gained answers | Lost answers |
|---|---:|---:|---:|---:|---:|
| all | 208 | 783 | 1830 | 191 | 0 |
| land | 157 | 674 | 1496 | 144 | 0 |
| water | 51 | 109 | 334 | 47 | 0 |
| first200 | 200 | 762 | 1759 | 182 | 0 |

The 200 distinct opponents include two water practice rounds as in part one. Each original close winner was checked by name. Extra answers are an offline result. Returning players were not measured.

## Mixed rankings

A plus marks a new animal. Ties use alphabetical order from the top. Review caught sprint and hover inflating turns, ordinary travel depressing a river dolphin and a suction feeder near the attack leaders. The rules and two input classifications above address them. The old zero speed scores stay unchanged.

### attack

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Megalodon 100 | + Zebrafish 0 |
| 2 | Orca 94 | + Woodlouse 0 |
| 3 | African Elephant 92 | + Tardigrade 0 |
| 4 | Hippopotamus 90 | + Swallowtail 0 |
| 5 | Sperm Whale 90 | + Stink Bug 0 |
| 6 | Asian Elephant 89 | + Stick insect 0 |
| 7 | Great White Shark 88 | + Starfish 0 |
| 8 | Rhinoceros 86 | + Sponge 0 |
| 9 | Indian Rhinoceros 84 | + Snail 0 |
| 10 | + African forest elephant 83.2 | + Slug 0 |
| 11 | Tiger Shark 83 | + Silverfish 0 |
| 12 | + Javan rhinoceros 82.7 | + Silkworm 0 |
| 13 | Black Rhinoceros 82 | + Seahorse 0 |
| 14 | Saltwater Crocodile 80 | + Sea urchin 0 |
| 15 | + Bluntnose sixgill shark 79.6 | + Sea snail 0 |

### defense

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Megalodon 96 | + Zebrafish 0 |
| 2 | African Elephant 94 | + Wolf spider 0 |
| 3 | Blue Whale 91 | + Water Strider 0 |
| 4 | Bowhead Whale 90.5 | + Tardigrade 0 |
| 5 | Asian Elephant 90 | + Swallowtail 0 |
| 6 | Sperm Whale 90 | + Stick insect 0 |
| 7 | + North Pacific right whale 86.9 | + Spider 0 |
| 8 | + North Atlantic right whale 86.4 | + Silverfish 0 |
| 9 | Humpback Whale 85 | + Silkworm 0 |
| 10 | Hippopotamus 84 | + Sea Angel 0 |
| 11 | + Southern right whale 83.4 | + Olm 0 |
| 12 | Fin Whale 83 | + Neon tetra 0 |
| 13 | Indian Rhinoceros 83 | + Moth 0 |
| 14 | Rhinoceros 82 | + Medaka 0 |
| 15 | Whale Shark 82 | + Locust 0 |

### agility

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Dragonfly 98 | + Starfish 4 |
| 2 | Gibbon 98 | + Sponge 4 |
| 3 | Hummingbird 98 | + Snail 4 |
| 4 | Cheetah 97 | + Sea urchin 4 |
| 5 | + American kestrel 96 | + Sea snail 4 |
| 6 | Flying Squirrel 96 | + Sea cucumber 4 |
| 7 | Gecko 96 | + Sea anemone 4 |
| 8 | + Kestrel 96 | + Scallop 4 |
| 9 | Peregrine Falcon 96 | + Sand dollar 4 |
| 10 | + Burrowing owl 94.3 | + Oyster 4 |
| 11 | Clouded Leopard 94 | + Mussel 4 |
| 12 | Octopus 94 | + Giant clam 4 |
| 13 | Pronghorn 94 | + Geoduck 4 |
| 14 | Snow Leopard 94 | + Coral 4 |
| 15 | + Pygmy marmoset 93.8 | + Clam 4 |

### stamina

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Albatross 96 | + Seahorse 21.3 |
| 2 | Pronghorn 96 | + Olm 24.1 |
| 3 | + Sei whale 96 | + Longhorn cowfish 24.2 |
| 4 | + Pilot whale 95.4 | + Barreleye 24.8 |
| 5 | Emperor Penguin 95 | + Rhinoceros beetle 25.3 |
| 6 | Leatherback Sea Turtle 95 | Titan Beetle 26 |
| 7 | + North Atlantic right whale 94.6 | Stag Beetle 26 |
| 8 | + North Pacific right whale 94.6 | Bombardier Beetle 28 |
| 9 | + Southern right whale 94.3 | Axolotl 28 |
| 10 | + Gray whale 94.1 | + Scorpion 29.7 |
| 11 | + Bryde's whale 94 | + Blobfish 30.4 |
| 12 | Sperm Whale 94 | + Fire ant 30.6 |
| 13 | + Omura's whale 93.9 | + Brown recluse spider 30.9 |
| 14 | + Whooping crane 93.7 | Dumbo Octopus 31 |
| 15 | Reindeer 93 | Chameleon 31 |

### intelligence

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Orca 99 | + Tardigrade 0 |
| 2 | Chimpanzee 96 | Portuguese Man o' War 5 |
| 3 | Crow 96 | + Starfish 8 |
| 4 | Orangutan 96 | + Sponge 8 |
| 5 | African Grey Parrot 95 | + Snail 8 |
| 6 | Raven 95 | + Slug 8 |
| 7 | + Sumatran orangutan 95 | + Sea urchin 8 |
| 8 | Bonobo 94 | + Sea snail 8 |
| 9 | Bottlenose Dolphin 94 | + Sea Hare 8 |
| 10 | Cockatoo 94 | + Sea cucumber 8 |
| 11 | Octopus 94 | + Sea anemone 8 |
| 12 | Capuchin Monkey 92 | + Scallop 8 |
| 13 | Cuttlefish 92 | + Sand dollar 8 |
| 14 | Kea 92 | + Oyster 8 |
| 15 | Magpie 91 | + Nudibranch 8 |

### special

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Poison Dart Frog 99 | Army Ant 24 |
| 2 | Box Jellyfish 98 | + Tardigrade 35 |
| 3 | + Electric catfish 98 | + Starfish 35 |
| 4 | Electric Eel 98 | + Sponge 35 |
| 5 | Octopus 98 | + Snail 35 |
| 6 | Gaboon Viper 97 | + Slug 35 |
| 7 | Mantis Shrimp 97 | + Sea urchin 35 |
| 8 | Pufferfish 97 | + Sea snail 35 |
| 9 | + Eastern green mamba 96.3 | + Sea Hare 35 |
| 10 | Blue-Ringed Octopus 96 | + Sea cucumber 35 |
| 11 | Bullet Ant 96 | + Scallop 35 |
| 12 | Deathstalker Scorpion 96 | + Sand dollar 35 |
| 13 | Inland Taipan 96 | + Oyster 35 |
| 14 | Naked Mole Rat 96 | + Nudibranch 35 |
| 15 | + Baird's beaked whale 95.8 | + Mussel 35 |

### raw_power

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Humpback Whale 100 | + Zebrafish 0 |
| 2 | Megalodon 100 | + Zebra Finch 0 |
| 3 | African Elephant 96 | + Yellow-bellied sea snake 0 |
| 4 | Blue Whale 96 | + Wren 0 |
| 5 | Bowhead Whale 95.5 | + Wood frog 0 |
| 6 | + North Pacific right whale 95.4 | + Wolf spider 0 |
| 7 | Fin Whale 95.3 | + Whip scorpion 0 |
| 8 | + North Atlantic right whale 95.3 | + Water Strider 0 |
| 9 | Sperm Whale 95 | + Vole 0 |
| 10 | + Southern right whale 94.8 | + Termite 0 |
| 11 | + Gray whale 94.1 | + Tardigrade 0 |
| 12 | Orca 94 | + Tarantula 0 |
| 13 | + Sei whale 93.9 | + Swift 0 |
| 14 | Asian Elephant 93 | + Swallow 0 |
| 15 | + Bryde's whale 92.9 | + Stick insect 0 |

### maneuverability

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Dragonfly 98 | + Starfish 4 |
| 2 | Gibbon 98 | + Sponge 4 |
| 3 | Hummingbird 98 | + Snail 4 |
| 4 | Cheetah 96 | + Sea urchin 4 |
| 5 | Flying Squirrel 96 | + Sea snail 4 |
| 6 | Gecko 96 | + Sea cucumber 4 |
| 7 | + American kestrel 95 | + Sea anemone 4 |
| 8 | + Kestrel 95 | + Scallop 4 |
| 9 | Peregrine Falcon 95 | + Sand dollar 4 |
| 10 | + Burrowing owl 94.4 | Portuguese Man o' War 4 |
| 11 | + Pygmy marmoset 94.1 | + Oyster 4 |
| 12 | Clouded Leopard 94 | + Mussel 4 |
| 13 | Northern Goshawk 94 | + Giant clam 4 |
| 14 | Octopus 94 | + Geoduck 4 |
| 15 | Snow Leopard 93 | + Coral 4 |

### endurance

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Albatross 96 | + Seahorse 21.1 |
| 2 | Pronghorn 96 | Titan Beetle 24 |
| 3 | + Sei whale 96 | + Rhinoceros beetle 24.2 |
| 4 | + Gray whale 95.7 | + Longhorn cowfish 24.2 |
| 5 | + Bryde's whale 95.6 | + Olm 24.6 |
| 6 | + Southern right whale 95.6 | Stag Beetle 25 |
| 7 | + North Atlantic right whale 95.5 | + Barreleye 25.6 |
| 8 | + North Pacific right whale 95.5 | Bombardier Beetle 28 |
| 9 | + Omura's whale 95.5 | Axolotl 28 |
| 10 | + Pilot whale 95.4 | + Scorpion 29.6 |
| 11 | Leatherback Sea Turtle 95 | Common Death Adder 30 |
| 12 | Sperm Whale 95 | + Fire ant 30.6 |
| 13 | + Whooping crane 94.5 | + African clawed frog 30.7 |
| 14 | Emperor Penguin 94 | + Blobfish 30.8 |
| 15 | + Reef manta ray 94 | Koala 31 |

### recovery

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Albatross 96 | + Fire ant 2.7 |
| 2 | Pronghorn 96 | + Silverfish 3.1 |
| 3 | Emperor Penguin 95 | + Tardigrade 3.6 |
| 4 | Camel 91 | Army Ant 4 |
| 5 | Axolotl 88 | Africanized Honey Bee 6 |
| 6 | Pelican 84 | + Wasp 7 |
| 7 | African Wild Dog 82 | + Katydid 7.5 |
| 8 | Sailfish 79 | Titan Beetle 8 |
| 9 | Salamander 79 | Praying Mantis 8 |
| 10 | Orca 78 | Bullet Ant 8 |
| 11 | Donkey 74 | + Termite 8.2 |
| 12 | Naked Mole Rat 74 | + Stink Bug 8.4 |
| 13 | + Antelope 73.8 | + Cabbage White 8.7 |
| 14 | + Toad 72.2 | + Butterfly 8.7 |
| 15 | Dhole 72 | + Ant 8.9 |

### tactics

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Orca 99 | + Tardigrade 0 |
| 2 | Chimpanzee 96 | Portuguese Man o' War 4 |
| 3 | Crow 96 | + Starfish 5 |
| 4 | Raven 95 | + Sponge 5 |
| 5 | Bottlenose Dolphin 92 | + Snail 5 |
| 6 | Octopus 92 | + Slug 5 |
| 7 | Orangutan 92 | + Sea urchin 5 |
| 8 | + Sumatran orangutan 91.8 | + Sea snail 5 |
| 9 | Capuchin Monkey 91 | + Sea Hare 5 |
| 10 | Cockatoo 91 | + Sea cucumber 5 |
| 11 | Cuttlefish 91 | + Sea anemone 5 |
| 12 | Magpie 91 | + Scallop 5 |
| 13 | + Rook 90.6 | + Sand dollar 5 |
| 14 | African Grey Parrot 90 | + Oyster 5 |
| 15 | Bonobo 90 | + Nudibranch 5 |

### senses

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | + Baird's beaked whale 97 | Portuguese Man o' War 12 |
| 2 | + Cuvier's beaked whale 97 | Army Ant 25 |
| 3 | Sperm Whale 97 | Titan Beetle 26 |
| 4 | Bottlenose Dolphin 96 | Stag Beetle 27 |
| 5 | Dragonfly 96 | Hercules Beetle 28 |
| 6 | Mantis Shrimp 96 | + Tardigrade 29.7 |
| 7 | Orca 96 | + Starfish 30 |
| 8 | + American kestrel 95 | + Sponge 30 |
| 9 | + Kestrel 95 | + Snail 30 |
| 10 | Peregrine Falcon 95 | + Slug 30 |
| 11 | Barn Owl 94 | + Sea urchin 30 |
| 12 | False Killer Whale 94 | + Sea snail 30 |
| 13 | Great Horned Owl 94 | + Sea Hare 30 |
| 14 | Hammerhead Shark 94 | + Sea cucumber 30 |
| 15 | Platypus 94 | + Sea anemone 30 |

### ferocity

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Megalodon 91 | + Sea Hare 0 |
| 2 | Orca 91 | + Megamouth shark 0 |
| 3 | Sloth Bear 91 | + Tardigrade 1 |
| 4 | Fighting Bull 90 | + Starfish 1 |
| 5 | Hippopotamus 89 | + Sponge 1 |
| 6 | Honey Badger 84 | + Snail 1 |
| 7 | African Lion 83 | + Slug 1 |
| 8 | Oceanic Whitetip Shark 82 | + Sea urchin 1 |
| 9 | Stoat 82 | + Sea snail 1 |
| 10 | American Pit Bull Terrier 80 | + Sea cucumber 1 |
| 11 | Betta Fish 80 | + Sea anemone 1 |
| 12 | False Killer Whale 80 | + Scallop 1 |
| 13 | Humboldt Squid 80 | + Sand dollar 1 |
| 14 | Indian Rhinoceros 80 | + Oyster 1 |
| 15 | Tiger Shark 80 | + Nudibranch 1 |

### weaponry

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Megalodon 100 | + Zebrafish 0 |
| 2 | Gaboon Viper 96 | + Woodlouse 0 |
| 3 | Box Jellyfish 93 | + Vole 0 |
| 4 | Great White Shark 91 | + Tardigrade 0 |
| 5 | Hippopotamus 91 | + Swallowtail 0 |
| 6 | Orca 89 | + Stick insect 0 |
| 7 | African Elephant 87 | + Starfish 0 |
| 8 | Inland Taipan 86 | + Sponge 0 |
| 9 | Portuguese Man o' War 86 | + Snail 0 |
| 10 | Tiger Shark 86 | + Slug 0 |
| 11 | Rhinoceros 85 | + Slow worm 0 |
| 12 | Black Mamba 84 | + Silverfish 0 |
| 13 | Indian Rhinoceros 84 | + Silver carp 0 |
| 14 | + Bluntnose sixgill shark 83.2 | + Silkworm 0 |
| 15 | + Javan rhinoceros 82.9 | + Shrew 0 |

### protection

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Bowhead Whale 88 | + Zebrafish 0 |
| 2 | African Elephant 84 | + Zebra Finch 0 |
| 3 | Whale Shark 84 | + Wood frog 0 |
| 4 | Blue Whale 82 | + Wolf spider 0 |
| 5 | Galapagos Tortoise 82 | + White-eye 0 |
| 6 | Hippopotamus 82 | + Water Strider 0 |
| 7 | Asian Elephant 80 | Vampire Squid 0 |
| 8 | Sperm Whale 80 | + Tarsier 0 |
| 9 | + North Pacific right whale 78.5 | + Tardigrade 0 |
| 10 | + Aldabra giant tortoise 78.3 | + Tarantula 0 |
| 11 | Megalodon 78 | + Swift 0 |
| 12 | + North Atlantic right whale 77.9 | + Swallowtail 0 |
| 13 | Humpback Whale 76 | + Swallow 0 |
| 14 | Indian Rhinoceros 76 | + Stick insect 0 |
| 15 | + Southern right whale 74.2 | + Spider 0 |

### toughness

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Megalodon 97 | + Wood frog 0 |
| 2 | African Elephant 95 | + Wolf spider 0 |
| 3 | Bowhead Whale 94 | Vampire Squid 0 |
| 4 | Blue Whale 93 | + Tardigrade 0 |
| 5 | Asian Elephant 92 | + Swallowtail 0 |
| 6 | Sperm Whale 92 | + Stink Bug 0 |
| 7 | + North Pacific right whale 89.3 | Stag Beetle 0 |
| 8 | + North Atlantic right whale 88.9 | + Silverfish 0 |
| 9 | Fin Whale 88 | + Silkworm 0 |
| 10 | Hippopotamus 88 | Red-Eyed Tree Frog 0 |
| 11 | Humpback Whale 88 | Portuguese Man o' War 0 |
| 12 | Whale Shark 88 | Poison Dart Frog 0 |
| 13 | + Southern right whale 86.2 | + Moth 0 |
| 14 | Indian Rhinoceros 85 | Monarch Butterfly 0 |
| 15 | Orca 84 | + Jumping spider 0 |

### speed

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Peregrine Falcon 99 | + Slug 0 |
| 2 | Cheetah 98 | Skunk 0 |
| 3 | Pronghorn 97 | Secretary Bird 0 |
| 4 | + Wahoo 92.6 | Sawfish 0 |
| 5 | + Yellowfin tuna 91.7 | Musk Ox 0 |
| 6 | Impala 91 | Mongoose 0 |
| 7 | Sailfish 89 | Maned Wolf 0 |
| 8 | Gibbon 88 | Mandrill 0 |
| 9 | Ostrich 88 | Lynx 0 |
| 10 | Orca 87 | Bongo 0 |
| 11 | Gazelle 86 | + Tardigrade 2 |
| 12 | Greyhound 86 | + Starfish 2 |
| 13 | Camel Spider 85 | + Sponge 2 |
| 14 | + Springbok 84.7 | + Snail 2 |
| 15 | + Sei whale 82.6 | + Sea urchin 2 |

### abilities

| Rank | Highest | Lowest |
|---:|---|---|
| 1 | Poison Dart Frog 99 | Army Ant 20 |
| 2 | + Electric catfish 98 | + Tardigrade 35 |
| 3 | Electric Eel 98 | + Starfish 35 |
| 4 | Box Jellyfish 97 | + Sponge 35 |
| 5 | Octopus 97 | + Snail 35 |
| 6 | Pufferfish 97 | + Slug 35 |
| 7 | Deathstalker Scorpion 96 | + Sea urchin 35 |
| 8 | Gaboon Viper 96 | + Sea snail 35 |
| 9 | + Banded sea krait 95.5 | + Sea Hare 35 |
| 10 | + Coral snake 95.3 | + Sea cucumber 35 |
| 11 | + Eastern green mamba 95.3 | + Scallop 35 |
| 12 | + Baird's beaked whale 95 | + Sand dollar 35 |
| 13 | Black-necked Spitting Cobra 95 | + Oyster 35 |
| 14 | Blue-Ringed Octopus 95 | + Nudibranch 35 |
| 15 | Inland Taipan 95 | + Mussel 35 |
