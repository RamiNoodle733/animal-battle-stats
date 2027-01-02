import assert from 'node:assert/strict';
import {existing, idFor, index, local, old, read, save, slug, write} from './source.mjs';

const refused = 'Dobermann|Duck|Copperhead|Chicken|Clam|Clownfish|Clouded yellow butterfly|Dove|Blue tit|Fer-de-lance|Golden Retriever|Groove-billed ani|Harlequin shrimp|Kingfisher|Megamouth shark|Mule|Newt|Olinguito|Salmon|Sand tiger shark|Short-eared owl|Stick insect|Toad|Woodpecker|Yellow-bellied sea snake'.split('|');
const everyday = 'Dog|Squirrel|Horse|Cow|Deer|Goat|Sheep|Frog|Turtle|Ant|Crab|Pigeon|Bee|Mouse|Moth'.split('|');
const first = [...refused,...everyday];
const {sorted,lookup,photo} = index();
const credits = read('../../data/rare/credits.json');
// Some group titles have a species photo that is not indexed under the species.
// Accept only a whole scientific name, or a reviewed unambiguous common name.
const matches = new Set(['Prairie dog','Wren','Rhea','Swift','Cottontail']);
const filenameMatches = (row,species,representative,name) => {
    if (!photo(row)) return false;
    const file = '-'+slug(credits[row[2]][2])+'-';
    return file.includes('-'+slug(species)+'-') ||
        (matches.has(name) && file.includes('-'+slug(representative)+'-'));
};
const words = sorted.filter(([n]) => /^[a-z]+$/i.test(n)).slice(0,300);
const titles = sorted.slice(0,300);
const important = new Set([...words,...titles].map(([n])=>slug(n)));
const pool = [];
let kind, arena, closest;
for (const line of local('candidates.txt').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) {
        const [,k,a,three] = line.match(/^\[(\w+) (land|water) (.*)\]$/);
        kind=k; arena=a; closest=three.split(', ');
        assert.equal(new Set(closest).size,3);
        for (const c of closest) assert.ok(old.some(x=>x.name===c),c);
        continue;
    }
    const [name,raw] = line.split('=');
    const [species,representative] = raw.split('@');
    const row = lookup(name);
    assert.ok(row && !existing.has(slug(name)), name);
    // Source ids identify pictures, and can be zero. The ABS key is never zero.
    const [title,views,id,groups] = row;
    const picture = representative ? lookup(representative) : row;
    const photoId = photo(picture) ? picture[2] : filenameMatches(row,species,representative,name) ? id : null;
    pool.push({name,species,...(representative ? {representative} : {}),slug:slug(name),
        absId:idFor(name),title,id,views,groups,kind,arena,photo:!!photoId,photoId,
        sourcePhoto:photo(row),...(photoId && !photo(picture) ? {photoBasis:'credit filename'} : {}),closest});
}
// Reserve room for uncommon water animals. Within each kind retain the highest-traffic titles.
// Every typed request and top-300 candidate must survive, even with no picture.
const compare = (a,b) => b.views-a.views || a.name.localeCompare(b.name,'en');
const must = a => first.includes(a.name) || important.has(a.slug) ||
    ['Earthworm','Snail','Wasp','Fly','Cricket','Grasshopper','Shrimp','Oyster','Wren','Robin','Sparrow','Loon','Tortoise','Pike','Trout','Perch','Heron','Seagull'].includes(a.name);
const chosen = new Set(pool.filter(must));
const available = Object.groupBy(pool,a=>a.kind);
for (const [k,rows] of Object.entries(available)) {
    const target = Math.round(rows.length * (k==='Fish' ? .90 : k==='Mammal' ? .80 : .88));
    const seats = Math.max(0,target - rows.filter(must).length);
    for (const a of rows.filter(x=>!chosen.has(x)).sort(compare).slice(0,seats)) chosen.add(a);
}
const priority = a => a.views * (a.arena==='water' ? 2 : 1);
for (const a of pool.sort((a,b)=>priority(b)-priority(a))) if (chosen.size<650) chosen.add(a);
for (const a of pool.slice().reverse()) if (chosen.size>650 && !must(a)) chosen.delete(a);
const list = [...first.map(name=>pool.find(a=>a.name===name)), ...[...chosen].filter(a=>!first.includes(a.name)).sort(compare)];
assert.equal(list.length,650);
for (const key of ['slug','absId']) assert.equal(new Set(list.map(a=>a[key])).size,list.length);
const byWord = new Map(list.map(a=>[a.slug,a.name]));
for(const a of list) if(a.representative) byWord.set(slug(a.representative),a.name);
const alias = {};
for (const line of local('coverage.txt').trim().split(/\r?\n/)) {
    const [decision,names] = line.split('|');
    for (const name of names.split(',')) alias[slug(name)]=decision;
}
function status([n,views],i) {
    const key=slug(n);
    const outcome=existing.get(key) ? 'existing / '+existing.get(key) : byWord.has(key) ? 'candidate / '+byWord.get(key) : alias[key];
    assert.ok(outcome, 'Needs review '+n);
    return [i+1,n,views,outcome];
}
const review={singleWords:words.map(status),allTitles:titles.map(status)};
for (const table of Object.values(review)) {
    assert.equal(table.length,300);
    for (const [,,,decision] of table) {
        const [action,target]=decision.split(' / ');
        if(action==='candidate') assert(list.some(a=>a.name===target),decision);
        else if(action==='existing') assert(old.some(a=>a.name===target),decision);
        else assert(action==='exclude' && target);
    }
}
save('coverage.json',review);
save('list.json',list);
const count = fn => list.filter(fn).length;
const wet = count(a=>a.arena==='water');
const photos = count(a=>a.photo);
const breakdown = Object.entries(Object.groupBy(list,a=>a.kind)).map(([k,v])=>k+' '+v.length).join(', ');
write('list.md', `# Animals to add

${list.length} choices would take 347 to ${347+list.length}. The first 25 are the refused spellings. Next come 15 everyday names, prioritizing the explicit examples and farm gaps. The rest are sorted by November 2026 English Wikipedia views. This is a proxy for familiarity, not a count of player requests.

${wet} water, ${650-wet} land. ${breakdown}. Dog represents a Labrador, Cow a dairy cow, Pigeon a rock dove and Duck a mallard. Breeds share a species. Mule is the requested hybrid. No second record for puma or panther.

` + 'The two tables in `coverage.json` audit the 300 highest-viewed single English words and the 300 highest-viewed titles including phrases. Columns are rank, word, views and decision. Mappings for words such as kitten are suggestions, not changes to live search. Broad taxonomic terms and rejected titles are accounted for.\n\n' +
'Run `node scripts/more-animals/list.mjs` to rebuild. The shortlist in `candidates.txt` groups animals by their three nearest roster comparisons (body plan, ecology, relatives). These comparisons are editorial. Scientific identifications are offline assignments for review. Each kind has a reserved share, with extra weight for water and priority for the two audits.\n\n' +
`A source title can describe a group or an alias. Its id, views and group letters stay with it. A zero means the index has no id. absId is the stable site id. sourcePhoto checks that title. For the representative, photo and photoId require a small WebP with credit on its own lookup or a matching species named in the title image credit. ${photos} have this match, ${650-photos} do not. These are inventory matches. Species in the pixels and suitability for publication remain unchecked.\n`);
console.log({size:list.length,wet,photos,breakdown});
