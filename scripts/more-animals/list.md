# Animals to add

650 choices would take 347 to 997. The first 25 are the refused spellings. Next come 15 everyday names, prioritizing the explicit examples and farm gaps. The rest are sorted by November 2026 English Wikipedia views. This is a proxy for familiarity, not a count of player requests.

294 water, 356 land. Mammal 242, Bird 96, Reptile 48, Invertebrate 18, Fish 147, Insect 29, Crustacean 20, Amphibian 13, Cephalopod 15, Arthropod 3, Cnidarian 4, Arachnid 8, Marsupial 7. Dog represents a Labrador, Cow a dairy cow, Pigeon a rock dove and Duck a mallard. Breeds share a species. Mule is the requested hybrid. No second record for puma or panther.

The two tables in `coverage.json` audit the 300 highest-viewed single English words and the 300 highest-viewed titles including phrases. Columns are rank, word, views and decision. Mappings for words such as kitten are suggestions, not changes to live search. Broad taxonomic terms and rejected titles are accounted for.

Run `node scripts/more-animals/list.mjs` to rebuild. The shortlist in `candidates.txt` groups animals by their three nearest roster comparisons (body plan, ecology, relatives). These comparisons are editorial. Scientific identifications are offline assignments for review. Each kind has a reserved share, with extra weight for water and priority for the two audits.

A source title can describe a group or an alias. Its id, views and group letters stay with it. A zero means the index has no id. absId is the stable site id. sourcePhoto checks that title. For the representative, photo and photoId require a small WebP with credit on its own lookup or a matching species named in the title image credit. 413 have this match, 237 do not. These are inventory matches. Species in the pixels and suitability for publication remain unchecked.
