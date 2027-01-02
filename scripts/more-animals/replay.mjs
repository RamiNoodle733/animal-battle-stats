import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import engine from '../../js/battle-engine.js';
import reference from '../audit/reference-matchups.js';
import {canFight, deal, fight, NEVER_OURS} from '../../astro/src/lib/extreme-diff.mjs';
import {arenaOf} from '../../astro/src/lib/barely.mjs';
import {local, old, read, slug} from './source.mjs';

const {ONE_V_ONE,GROUPS,ARENAS}=reference;
function benchmarks(db) {
    return [...ONE_V_ONE.map(([a,b])=>engine.compare(db.get(a),db.get(b)).probability),
        ...GROUPS.map(([a,n,b,m])=>engine.compareGroups(db.get(a),db.get(b),n,m).probability),
        ...ARENAS.map(([a,b,arena])=>engine.compare(db.get(a),db.get(b),{arena}).probability)];
}
const opening=pool=>Array.from({length:16},(_,day)=>deal(day,pool));

export function controls(before,byName) {
    const baseline=benchmarks(before);
    assert.deepEqual(benchmarks(byName),baseline);
    const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const pools=read('../../data/extreme-diff-fighters.json');
    const originalPools=globalThis.structuredClone(pools);
    const locked={reference:hash(baseline),pools:hash(pools),days0to15:hash(opening(originalPools))};
    assert.deepEqual(locked,read('baseline.json'),'Existing reference results or day sequence changed');
    return {baseline,pools};
}

export function firstBets(input,before,byName) {
    const fights=[];
    const fixtures=local('expectations.txt').trim().split(/\r?\n/).filter(s=>!s.startsWith('#'));
    assert.deepEqual(fixtures.map(s=>s.split('|')[0]),input.map(a=>a.name));
    for (const line of fixtures) {
        const [name,beats,loses]=line.split('|');
        const opponents=new Set();
        for(const [expected,text] of [['win',beats],['loss',loses]]) {
            for(const foe of text.split(',').filter(Boolean)) {
                assert.ok(before.has(foe)&&foe!=='Human'&&!opponents.has(foe),name+' / '+foe);
                opponents.add(foe);
                const {end,percent}=fight(engine,byName.get(name),before.get(foe),'neutral');
                fights.push({name,foe,expected,end,percent});
            }
        }
        assert.equal(opponents.size,10,name);
    }
    return fights;
}

export function allowed(a,arena) {
    const s=slug(a.name);
    const g=a.type==='Bird'?'birds':['Insect','Arachnid','Arthropod','Invertebrate'].includes(a.type)?'bugs':'';
    return canFight({s,g,gr:a.traits.land*10+a.traits.water},arena);
}

export function daily(all,candidates,pools,details=false) {
    const originalPools=globalThis.structuredClone(pools);
    const newSet=new Set(candidates.map(a=>a.name));
    const rows=[];
    const bySlug=new Map(all.map(a=>[slug(a.name),a]));
    function countAnswers(s,arena) {
        const b=bySlug.get(s);
        assert.ok(b&&allowed(b,arena),s);
        const winners=roster=>roster.filter(a=>a!==b&&allowed(a,arena)&&!NEVER_OURS.includes(slug(a.name))).filter(a=>{
            const result=fight(engine,a,b,arena);
            return result.end==='win'&&result.hp<=15;
        }).map(a=>a.name).sort();
        const was=winners(all.slice(0,old.length)),now=winners(all);
        assert.deepEqual(now.filter(n=>!newSet.has(n)),was);
        return {arena,opponent:b.name,before:was.length,after:now.length,added:details ? now.filter(n=>newSet.has(n)) : undefined};
    }
    for (const [arena,opponents] of Object.entries(pools)) for(const s of opponents) rows.push(countAnswers(s,arena));
    assert.deepEqual(pools,originalPools); assert.deepEqual(opening(pools),opening(originalPools));
    // The pools contain 198 distinct opponents. Complete the 200 with playable
    // warm-ups selected from the old roster alone, before considering new answers.
    const seen=new Set();
    const unique=[],repeat=[];
    for(const r of rows) {
        (seen.has(r.opponent)?repeat:unique).push(r);
        seen.add(r.opponent);
    }
    const models=Object.fromEntries(Object.keys(pools).map(arena=>[arena,new Map(
        all.slice(0,old.length).filter(a=>allowed(a,arena)).map(a=>[slug(a.name),a]))]));
    const practice=[];
    for (const s of [...models.water.keys()].sort()) {
        if(unique.length+practice.length>=200) break;
        if(!seen.has(bySlug.get(s).name)&&arenaOf(engine,models,s,pools)==='water') practice.push(countAnswers(s,'water'));
    }
    const ordered=[...unique,...practice,...repeat];
    assert.equal(new Set(ordered.slice(0,200).map(r=>r.opponent)).size,200);
    const summarize=group=>({count:group.length,before:group.reduce((s,x)=>s+x.before,0),after:group.reduce((s,x)=>s+x.after,0),
        improved:group.filter(x=>x.after>x.before).length,lost:group.filter(x=>x.after<x.before).length});
    const summary={first200:summarize(ordered.slice(0,200)),unique:unique.length,all:summarize(rows),
        land:summarize(rows.filter(r=>r.arena==='land')),water:summarize(rows.filter(r=>r.arena==='water'))};
    assert.equal(summary.first200.count,200);
    return {summary,practice,ordered,unique,rows};
}
