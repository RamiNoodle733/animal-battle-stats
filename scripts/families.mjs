// Names that are right in our games and useless as an example: a word for a whole family (for build-lion.mjs and build-letters.mjs).
export const FAMILY = new Set(('Mammal,Bird,Fish,Insect,Reptile,Rodent,Marsupial,Pinniped,Cetacean,Primate,Passerine,Pterosaur,Dinosaur,Artiodactyl,Teleost,Cephalopod,Mustelid,Monotreme,Viverrid,Bird of prey,'
    + 'Ray-finned fish,Squamate,Crustacean,Earless seal,Songbird,Beetle,Arachnid,Even-toed ungulate,Ungulate,Siphonophore,Echinoderm,Nematode,Lagomorph,Megabat,Feathered dinosaur,Old World monkey,New World monkey,'
    + 'Horned owl,Isopod,Venomous snake,Vertebrate,Invertebrate,Bony fish,Cartilaginous fish,Flatfish,Rorqual,Baleen whale,Toothed whale,Sparrowhawk,Terrier,Retriever,Hound,Spaniel,Draft horse,Lepidopteran,Tadpole,'
    + 'Caterpillar,Calf,Foal,Kitten,Puppy,Cattle,Fowl,Junglefowl,Great ape,Ape,Slippery dick,Nigersaurus,Bed bug,Pariah dog,Indian pariah dog,Great tit,Tit,Crocodylia,True bug,Placental mammal,Theropoda,Sauropoda,Dromaeosauridae,Feliform,Cnidarian,'
    + 'Ruminant,Megafauna,Equines,Decapod,Amphipod,Copepod,Cervine,Dasyurid,Paralarva,Nautiloid,Odd-toed ungulate,Auk,Kauaʻi ʻōʻō,Oceanic dolphin,Sponge,Cockchafer,Stallion,Grizzly–polar bear hybrid,Fancy rat,Amoeba,Moggy,Big cat,Aquatic mammal').split(','));
// Pigs are none of our answers (judge() in rare.mjs).
export const PIG = /\b(peccary|boar|warthog|hog|swine|babirusa|razorback|javelina|bushpig)\b|(?<!guinea )\bpig\b/i;
