// Only body-plan membership is imported. The audit's offsets and individual
// corrections would leak the very ratings that the validation tries to predict.
import archetypes from '../../scripts/audit/archetypes.js';
import traits from '../../lib/battle-traits.js';
import assert from 'node:assert/strict';

export const sub = ['raw_power','maneuverability','endurance','recovery','tactics','senses',
    'ferocity','weaponry','protection','toughness','speed','abilities'];
export const head = ['attack','defense','agility','stamina','intelligence','special'];
export const keys = [...head,...sub];

// One scoring table. Entries are offsets from the fitted ordinary animal of
// this build. They are fitted out of the training targets before adding back.
// Primary weapon and protection are exclusive. One additional mechanism may
// count once. Values in the first six columns are in head order above.
export const points = {
    subRatings: {
        regeneration:{recovery:15}, sonar:{senses:9}, heat:{senses:9}, electricitySense:{senses:9}
    },
    // Adult filter feeders without jaws or a pursuit stroke. The old roster
    // has no bivalves. Do not transfer the mobility of a swimming mollusc.
    // Simple shell withdrawal is already priced in defense. Its special and
    // abilities ceilings use the roster's Red-eared Slider (52 for each).
    ceilings: {
        bivalve:{attack:0, agility:4, intelligence:8, special:52, raw_power:2, maneuverability:4,
            tactics:5, senses:30, ferocity:1, weaponry:0, speed:2, abilities:52}
    },
    // Arena ratings concern fighting in deep water, not retrieving or swimming.
    // All eight domestic breeds on the existing roster use these same traits.
    arenaByPlan:{dog:{land:3,water:1,team:true}},
    // Movement is separate from the organ used to strike. Apply even where
    // nobody has clocked a speed. The default is ordinary walking or swimming.
    movement: {
        ordinary:[0,0,0,0,0,0], flight:[0,0,8,3,0,0], perch:[0,0,3,0,0,0],
        sprint:[0,0,13,-5,0,2], cruise:[0,0,4,11,0,2], climb:[0,0,6,0,0,0],
        crawl:[0,0,-12,-5,0,0], drift:[-5,-2,-32,-15,-12,0],
        slowSwim:[-5,-3,-18,-7,0,0], hop:[0,0,8,0,0,0], burrow:[0,0,-7,-2,0,0]
    },
    weapon: {
        none:[-5,0,0,0,0,0], bite:[0,0,0,0,0,0], claws:[4,0,1,0,0,1],
        horns:[2,1,0,0,0,1], kick:[0,0,0,0,0,1], beak:[-1,0,0,0,0,0],
        talons:[5,0,0,0,0,4], pinch:[1,0,0,0,0,1], constrict:[6,1,0,0,0,9],
        electric:[7,0,0,0,0,32], sting:[3,0,0,0,0,12],
        mild:[3,0,0,0,0,9], strong:[16,0,0,0,0,23], severe:[24,0,0,0,0,30],
        tusks:[6,1,0,0,0,4], saw:[6,0,0,0,0,15], club:[10,0,0,0,0,24]
    },
    protection: {
        none:[0,0,0,0,0,0], shell:[0,16,-4,0,0,4], plates:[0,7,-1,0,0,3],
        quills:[0,12,0,0,0,17], hide:[0,5,0,0,0,0], blubber:[0,4,0,0,0,1],
        toxin:[0,7,0,0,0,18], spines:[0,11,0,0,0,23]
    },
    mechanism: {
        none:[0,0,0,0,0,0], sonar:[0,0,0,0,0,16], disguise:[0,0,0,0,0,14],
        glide:[0,0,2,0,0,15], chemical:[0,1,0,0,0,18], regeneration:[0,0,0,0,0,14],
        dive:[0,0,0,4,0,9], navigation:[0,0,0,4,0,9], adhesion:[0,0,2,0,0,17],
        tools:[0,0,0,0,6,7], silent:[0,0,0,0,0,10], heat:[0,0,0,0,0,5],
        electricitySense:[0,0,0,0,0,11], hover:[0,0,5,0,0,12],
        refuge:[0,0,0,0,0,9], drilling:[0,0,0,0,0,10]
    }
};
export const plans = {
    bigcat:'claws',cheetah:'claws',smallcat:'claws',bear:'claws hide',canid:'bite',dog:'bite',
    hyena:'bite',mustelid:'bite',smallomni:'bite',ape:'bite',monkey:'bite',megaherb:'horns hide',
    bovine:'horns hide',horned:'horns',smallhorn:'horns',plainherb:'kick',pig:'tusks hide',
    pinniped:'bite blubber',toothedwhale:'bite blubber sonar',baleen:'none blubber dive',
    shark:'bite none electricitySense',gentlegiant:'none',predfish:'bite',smallfish:'bite',
    croc:'bite plates',constrictor:'constrict',venomsnake:'severe',lizard:'bite',turtle:'beak shell',
    raptor:'talons',bigbird:'beak',ratite:'kick',smallbird:'beak',smallprey:'bite',
    armored:'bite shell',cephalopod:'beak none disguise',crustacean:'pinch plates',jelly:'severe',
    amphibian:'bite',venombug:'strong',bigbug:'mild plates',bug:'bite',bivalve:'none shell'
};
// Field annotations for exceptions to the ordinary body plan. No rating overrides.
const exceptions=new Map();
function annotate(names, codes) {
    for(const name of names.split('|')) {
        assert(!exceptions.has(name),name);
        exceptions.set(name,codes);
    }
}
annotate('African Elephant|Asian Elephant','tusks hide');
annotate('Hippopotamus','bite hide');
annotate('Walrus','tusks blubber dive');
annotate('Elephant Seal|Seal|Leopard Seal|Sea Lion','bite blubber dive');
annotate('Manatee','none blubber');
annotate('Koala|Beaver|Wombat|Capybara|Quokka','bite');
annotate('Sloth|Anteater|Aardvark','claws');
annotate('Skunk','bite none chemical');
annotate('Platypus','mild none electricitySense');
annotate('Honey Badger','bite hide');
annotate('Sea Otter|Chimpanzee|Orangutan|Capuchin Monkey','bite none tools');
annotate('Raven|Crow|Kea|Cockatoo|African Grey Parrot','beak none tools');
annotate('Porcupine|Hedgehog','bite quills');
annotate('Pangolin','claws shell');
annotate('Flying Squirrel|Sugar Glider','bite none glide');
annotate('Vampire Bat','bite none sonar');
annotate('Rabbit','kick');
annotate('Electric Eel','electric');
annotate('Sawfish','saw');
annotate('Arapaima','bite plates');
annotate('Swordfish|Marlin|Sailfish','saw');
annotate('Tuna|Goldfish|Anglerfish','none');
annotate('Lionfish|Stonefish|Stingray','sting spines');
annotate('Pufferfish','beak spines');
annotate('Alligator Snapping Turtle|Snapping Turtle','bite shell');
annotate('Leatherback Sea Turtle','beak hide dive');
annotate('Gila Monster|Komodo Dragon','strong');
annotate('Gecko','bite none adhesion');
annotate('Chameleon','bite none disguise');
annotate('Boomslang|Saw-scaled Viper','strong');
annotate('Gaboon Viper','severe none disguise');
annotate('Bushmaster|Rattlesnake','severe none heat');
annotate('Great Horned Owl|Eurasian Eagle-Owl|Snowy Owl|Barn Owl','talons none silent');
annotate('Emperor Penguin|Puffin|Osprey','beak none dive');
annotate('Albatross|Goose|Stork','beak none navigation');
annotate('Hummingbird','beak none hover');
annotate('Mantis Shrimp','club plates');
annotate('Blue-Ringed Octopus','severe none disguise');
annotate('Nautilus','beak shell');
annotate('Colossal Squid|Giant Squid|Humboldt Squid|Vampire Squid|Dumbo Octopus','beak none dive');
annotate('Poison Dart Frog','none toxin');
annotate('Salamander','bite toxin');
annotate('Axolotl|Hellbender','bite none regeneration');
annotate('Africanized Honey Bee|Hornet|Tarantula Hawk|Bullet Ant','sting');
annotate('Giant Centipede','strong plates');
annotate('Camel Spider','bite plates');
annotate('Emperor Scorpion','sting plates');
annotate('Hercules Beetle|Stag Beetle','horns plates');
annotate('Titan Beetle|Ladybug','bite plates');
annotate('Bombardier Beetle','bite plates chemical');
annotate('Monarch Butterfly','none toxin navigation');
annotate('Praying Mantis','claws none disguise');
annotate('Dragonfly','bite none hover');
annotate('Mosquito','none');

const motion=new Map();
function moves(value,names) {
    for (const name of names.split('|')) {
        assert.ok(!motion.has(name),name);
        motion.set(name,value);
    }
}
moves('flight','Dragonfly|Hornet|Africanized Honey Bee|Tarantula Hawk|Monarch Butterfly|Mosquito|Vampire Bat|Flying Fox');
moves('sprint','Cheetah|Greyhound|Pronghorn|Gazelle|Impala|Peregrine Falcon|Sailfish|Mako Shark|Barracuda');
moves('hop','Kangaroo|Wallaby|Quokka|Rabbit|Bullfrog|Red-Eyed Tree Frog|Poison Dart Frog');
moves('climb','Flying Squirrel|Sugar Glider|Clouded Leopard|Gecko|Leopard Gecko|Spider Monkey|Gibbon|Capuchin Monkey|Orangutan|Red Panda|Huntsman Spider|Praying Mantis');
moves('burrow','Naked Mole Rat|Badger|Honey Badger|Aardvark|Wombat|Armadillo|Mexican Red-knee Tarantula');
moves('crawl','Sloth|Pangolin|Japanese Spider Crab|King Crab|Coconut Crab|Lobster|Russian Tortoise|Galapagos Tortoise|Hercules Beetle|Stag Beetle|Titan Beetle|Bombardier Beetle|Goliath Birdeater|Hedgehog');
moves('slowSwim','Greenland Shark|Goblin Shark|Anglerfish|Stonefish|Nautilus|Ocean Sunfish|Vampire Squid|Dumbo Octopus|Manatee');
moves('drift',"Portuguese Man o' War");
moves('cruise','Leatherback Sea Turtle|Tuna|Marlin|Swordfish|Great White Shark|Oceanic Whitetip Shark|Hammerhead Shark|Manta Ray|Albatross|Arctic Wolf|Gray Wolf|African Wild Dog|Reindeer|Wild Horse');

export function features(a) {
    const {plan=archetypes.groupOf(a.name), equipment=exceptions.get(a.name) || plans[plan]}=a;
    assert.ok(Object.hasOwn(plans,plan),a.name);
    const [weapon,protection='none',mechanism='none',extra]=equipment.split(' ');
    assert.equal(extra,undefined,'Only one primary weapon, protection and mechanism allowed');
    const {land,water,team}=a.traits ?? traits.traitsFor(a.name);
    assert.ok(a.weight_kg>0);
    const movement=a.movement ?? motion.get(a.name) ??
        (['smallbird','raptor'].includes(plan) ? 'flight' : 'ordinary');
    const effects=[weapon,protection,mechanism,movement].map((v,i)=>{
        const effect=points[['weapon','protection','mechanism','movement'][i]][v];
        assert.ok(Array.isArray(effect),v);
        return effect;
    });
    const h=head.map((_,i)=>effects.reduce((sum,row)=>sum+row[i],0));
    const [attack,defense,agility,stamina,intelligence,special]=h;
    const bonus=points.subRatings[mechanism];
    const offset=[...h,0,agility,stamina,bonus?.recovery??0,intelligence,
        bonus?.senses??0,0,attack,defense,0,0,special];
    return {plan,weapon,protection,mechanism,movement,kind:a.type,land,water,team:Number(team),
        social:Number(a.isSocial),night:Number(a.isNocturnal),logKg:Math.log10(a.weight_kg),
        speed:a.speed_mps>0 ? Math.log10(a.speed_mps) : null,offset};
}
