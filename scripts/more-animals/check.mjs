import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import engine from '../../js/battle-engine.js';
import audit from '../audit/checks.js';
import {fight} from '../../astro/src/lib/extreme-diff.mjs';
import {existing, local, old, read, save as store, slug, write as put} from './source.mjs';
import {head, sub, points} from './traits.mjs';
// Reproduce the archived 40 and the original fit. assemble.mjs replays the
// same expectations on the repaired ruler and the new sourced profiles.
import {originalRate,validate} from './ruler.mjs';
import {allowed, controls, daily, firstBets} from './replay.mjs';

const verify=process.argv.includes('--verify');
const save=verify ? (file,value)=>assert.ok(JSON.stringify(read(file))===JSON.stringify(value),file) : store;
const write=verify ? (file,value)=>assert.equal(local(file).replaceAll('\r','').trimEnd(),value.trimEnd(),file) : put;

const list=read('list.json'), input=read('first-40.json');
const validation=read('validation.json');
const {ranked,...current}=validate();
assert.deepEqual(validation,current,'Rebuild validation with ruler.mjs');
assert.deepEqual(read('held-out.json'),ranked);
assert.equal(ranked.length,347);
const reviewed=local('outliers.md').split(/\r?\n/).filter(s=>s.startsWith('| ['));
assert.equal(reviewed.length,30);
for(const [i,r] of ranked.slice(0,30).entries()) {
    assert.ok(reviewed[i].includes('['+r.name+']') &&
        reviewed[i].includes('| '+[r.mae,r.largest,r.actual,r.predicted].join(' | ')+' |'),
    'Review the explanation of '+r.name+' in outliers.md');
}
assert.equal(validation.bands.reduce((n,b)=>n+b.n,0),347);
for (const slope of Object.values(current.slopes)) assert.ok(Math.abs(slope)<0.5,'Size trend exceeds half a point per decade');
const method=current.best;
const candidates=input.map(a=>{
    const fighter={...a,traits:{...a.traits,...points.arenaByPlan[a.plan]}};
    return {...fighter,...originalRate(fighter,method)};
});
if(!process.argv.includes('--rate')) assert.deepEqual(candidates,input,'Stale scores. Review inputs and use --rate.');
const before=audit.fighters(old,audit.loadHuman());
const byName=new Map(before);
assert.equal(input.length,40);
assert.equal(list.length,650);
const ids=new Set(old.map(a=>a._id)), labels=new Map(existing);
const names=new Set(), scientific=new Set(old.map(x=>x.scientific_name));
for(const [breed,cap] of [['Canis familiaris',25],['Felis catus',12]]) {
    const live=old.filter(a=>a.scientific_name===breed&&a.name!=='Dingo');
    assert(list.filter(a=>a.species===breed).length+live.length<=cap);
    if(breed==='Canis familiaris') for(const a of live) assert.deepEqual(before.get(a.name).traits,points.arenaByPlan.dog);
}
const credits=read('../../data/rare/credits.json');
for (const [i,a] of list.entries()) {
    assert.ok(!ids.has(a.absId) && !labels.has(a.slug) && !names.has(a.slug),a.name);
    assert.ok(['Canis familiaris','Felis catus','Bos taurus'].includes(a.species)||!scientific.has(a.species),a.species);
    scientific.add(a.species); ids.add(a.absId); names.add(a.slug);
    assert.equal(a.photo,!!a.photoId);
    assert.ok(Number.isFinite(a.views)&&a.views>=0&&['land','water'].includes(a.arena));
    assert.doesNotMatch(a.name,/\b(pig|pigs|swine|boar|warthog|hog|dinosaur|devil|ghost|god|human|puma|panther)\b/i);
    if (a.photo) assert(credits[a.photoId]?.length>=3);
    assert.equal(new Set(a.closest).size,3);
    for(const c of a.closest) assert(before.has(c));
    if (i<40) assert.equal(a.name,input[i].name);
}
for (const [i,a] of candidates.entries()) {
    assert.equal(a.scientific_name,list[i].species);
    assert.equal(a._id,list[i].absId);
    assert.equal(a.image,list[i].photoId ? '/images/rare/s/'+list[i].photoId+'.webp' : null);
    assert.ok(a.description.length>=120 && a.description.length<=200 && a.description.split('. ').length===2);
    assert.doesNotMatch(JSON.stringify(a),/—|evolv|evolution|holiday|\bmagic\b/i);
    assert.ok(a.weight_kg>0 && a.length_cm>0 && a.diet.length && a.habitat && a.class && a.biome);
    assert.equal(typeof a.isSocial,'boolean'); assert.equal(typeof a.isNocturnal,'boolean');
    assert.equal(typeof a.traits.team,'boolean');
    assert.ok(allowed(a,list[i].arena),a.name+' is ineligible in its primary arena');
    for(const k of ['land','water']) assert([0,1,2,3].includes(a.traits[k]));
    assert.equal(a.battle_profile.strengths.length,3); assert.equal(a.battle_profile.weaknesses.length,3);
    for(const l of [a.special_abilities,a.unique_traits]) assert.equal(new Set(l).size,2);
    for(const k of ['weight_kg','height_cm','length_cm','lifespan_years','speed_mps','bite_force_psi','bite_force_n']) {
        const source=a.sources[k];
        if(a[k]===null) assert.ok(source.reason);
        else assert(a[k]>0 && source.source && (source.source!=='memory'||source.unsure),a.name+' '+k);
    }
    for(const v of [...head.map(k=>a[k]),...sub.map(k=>a.substats[k])]) assert.ok(Number.isFinite(v)&&v>=0&&v<=100);
    assert.ok(a.other_names.length>=1);
    for (const s of [a.name,...a.other_names]) {
        assert.ok(!labels.has(slug(s))||labels.get(slug(s))===a.name,'Conflicting alias '+s);
        labels.set(slug(s),a.name);
    }
    byName.set(a.name,a);
}
const {baseline,pools}=controls(before,byName);
const fights=firstBets(input,before,byName);
const misses=fights.filter(f=>f.expected!==f.end);
for (const f of misses) console.log(f.name,'vs',f.foe,'expected',f.expected,'got',f.end,f.percent+'%');
console.log(fights.length,'expectations,',misses.length,'misses,',baseline.length,'references identical');

// All old-new pairs once, then each unordered new-new pair. Preserve directed
// win counts and band percentiles. Ties count half for the ranking only.
const all=[...old,...candidates].map(a=>byName.get(a.name));
const board=all.map(a=>({name:a.name,kg:a.weight_kg,power:Math.floor(Math.log10(a.weight_kg)),
    added:!before.has(a.name),wins:0,draws:0,losses:0,vsOld:0,vsNew:0}));
let pairs=0;
for(let i=0;i<all.length;i++) for(let j=0;j<i;j++) {
    const {end}=fight(engine,all[i],all[j],'neutral');
    if (board[i].added) pairs++;
    for (const [a,b,win] of [[board[i],board[j],end==='win'],[board[j],board[i],end==='loss']]) {
        if(end==='draw') a.draws++;
        else if(win) {a.wins++; a[b.added?'vsNew':'vsOld']++}
        else a.losses++;
    }
}
assert.equal(pairs,40*347+40*39/2);
const round=x=>Math.round(10*x)/10;
const median=xs=>{const ordered=[...xs].sort((a,b)=>a-b);return (ordered[Math.floor((xs.length-1)/2)]+ordered[Math.floor(xs.length/2)])/2};
for(const r of board) {
    assert.equal(r.wins+r.draws+r.losses,386);
    // Remove the engine's exact mass bonus before comparing combat ratings.
    const a=byName.get(r.name);
    r.rating=round(engine.FACTORS.reduce((sum,f)=>sum+a[f.key]*f.weight,0));
    const near=board.filter(b=>!b.added&&b!==r).sort((a,b)=>Math.abs(Math.log(a.kg/r.kg))-Math.abs(Math.log(b.kg/r.kg))).slice(0,12);
    const values=near.map(b=>engine.FACTORS.reduce((sum,f)=>sum+byName.get(b.name)[f.key]*f.weight,0));
    r.vsSimilar=round(r.rating-median(values));
    r.flag=Math.abs(r.vsSimilar)>=8 ? (r.vsSimilar>0?'high':'low') : null;
}
const bands=Object.entries(Object.groupBy(board,r=>r.power)).map(([power,rows])=>({
    power:+power,rows:rows.sort((a,b)=>(b.wins+b.draws/2)-(a.wins+a.draws/2))
})).sort((a,b)=>a.power-b.power);
const flagged=board.filter(x=>x.added&&x.flag);
console.log('Neutral pairs involving additions',pairs,'flagged',flagged.map(a=>[a.name,a.vsSimilar]));
save('bands.json',bands);

const {summary,practice,ordered,unique,rows}=daily(all,candidates,pools,true);
if(process.argv.includes('--rate')) save('first-40.json',candidates);
console.log(summary);
save('close-wins.json',{summary,practice:practice.map(r=>r.opponent),opponents:ordered});
save('checks.json',{references:baseline.length,expectations:fights.length,misses,pairs,flagged,summary});
write('results.md',[
    '# Fight checks','',
    'The neutral test used ten written favorites per new animal. '+(fights.length-misses.length)+' of '+fights.length+' agreed. The '+baseline.length+' original reference probabilities were unchanged.',
    ...misses.map(x=>'- '+x.name+' vs '+x.foe+' expected '+x.expected+', got '+x.end+' ('+x.percent+'% for '+x.name+').'),'',
    '## Relative strength','',
    'All '+pairs+' new pairings were played, plus all old pairings for comparison. Each fighter sees 386 opponents. bands.json sorts each tenfold kg band by wins plus half the draws. A flag means at least eight weighted rating points above or below the median of twelve old fighters nearest in log weight. The size bonus is excluded from this diagnostic. It is included in every fight.',
    ...flagged.map(a=>'- '+a.name+' '+a.flag+' ('+a.vsSimilar+' points).'),'',
    '## Extreme Diff','',
    'The frozen pools contain '+unique.length+' different names. For 200 distinct opponents we take each once (land first), plus the first eligible water warm-ups in slug order from the old roster ('+practice.map(r=>r.opponent).join(', ')+'). The full daily total separately includes all '+rows.length+' opponent and arena pairs. Each count starts with no guesses spent and uses the actual eligibility and HP rules. We exclude the three hidden suggestions just as closest() does.',
    '', '| Set | Opponents | Close wins before | After | Improved | Lost any |','|---|---:|---:|---:|---:|---:|',
    ...Object.entries(summary).filter(([,v])=>v.count).map(([k,v])=>'| '+[k,v.count,v.before,v.after,v.improved,v.lost].join(' | ')+' |'),'',
    'Only the available answers change in this simulation. Day zero through day 15 and both ordered opponent pools are pinned against the original snapshot. No production or saved game data is written.'
].join('\n'));
