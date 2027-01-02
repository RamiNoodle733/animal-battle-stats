import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {pathToFileURL} from 'node:url';
import {features, keys, head, sub, points} from './traits.mjs';
import {old, read, save} from './source.mjs';
import {capRatings, equipment, farm, genus, locomotion, minds, passive, peakKmh, relatives, turning} from './scale.mjs';

const round=n=>Math.round(n*100)/100;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const mass=({logKg:x})=>[x,Math.max(0,x+2),Math.max(0,x),Math.max(0,x-2),Math.max(0,x-4)];
const category=['plan','kind','weapon','protection','mechanism','movement'];
const rows=old.map(a=>{
    const f=features(a);
    return {name:a.name,f,y:keys.map((k,i)=>(a[k]??a.substats[k])-f.offset[i])};
});
// A column for a held-out category with no training examples is all zero.
// No animal name, description, inherited rating, or sub-rating is a predictor.
const levels=category.flatMap(k=>[...new Set(rows.map(r=>r.f[k]))].sort().map(v=>[k,v]));
function vector(f) {
    return [1,...mass(f),f.land/3,f.water/3,f.team,f.social,f.night,Number(f.speed!==null),
        f.speed===null ? 0 : f.speed-1,...levels.map(([k,v])=>Number(f[k]===v)*(k==='plan'?1.25:1))];
}
rows.forEach(r=>{r.x=vector(r.f)});
const p=rows[0].x.length;
const width=p+keys.length;
// Solve (X'X + penalty) B = X'Y for all 18 outputs together. For each fold
// rebuild from that fold alone, including the residuals used by neighbours.
function coefficients(train) {
    const a=Array.from({length:p},(_,i)=>{
        const row=new Float64Array(width);
        row[i]=i===0?0:i<=5?0.45:3;
        return row;
    });
    for (const {x,y} of train) {
        for(let i=0;i<p;i++) if(x[i]) {
            const row=a[i];
            for(let j=i;j<p;j++) row[j]+=x[i]*x[j];
            for(let j=0;j<keys.length;j++) row[p+j]+=x[i]*y[j];
        }
    }
    // Symmetric positive definite. Eliminate upper triangle with its transpose.
    for(let i=0;i<p;i++) {
        const pivot=a[i][i];
        assert.ok(pivot>0);
        for(let j=i+1;j<p;j++) if(a[i][j]) {
            const ratio=a[i][j]/pivot;
            for(let k=j;k<width;k++) a[j][k]-=ratio*a[i][k];
        }
    }
    for(let i=p-1;i>=0;i--) {
        for(let j=i+1;j<p;j++) if(a[i][j])
            for(let k=p;k<width;k++) a[i][k]-=a[i][j]*a[j][k];
        for(let k=p;k<width;k++) a[i][k]/=a[i][i];
    }
    return a;
}
function linear(x,B) {
    const y=new Float64Array(keys.length);
    for(let i=0;i<p;i++) if(x[i]) for(let j=0;j<y.length;j++) y[j]+=x[i]*B[i][p+j];
    return y;
}
function distance(a,b) {
    return Math.abs(a.logKg-b.logKg) + 1.65*(a.plan!==b.plan) + 0.8*(a.kind!==b.kind)
        + 0.45*(a.weapon!==b.weapon) + 0.45*(a.protection!==b.protection)
        + 0.25*(a.mechanism!==b.mechanism) + 0.25*Math.abs(a.water-b.water)
        + 0.2*(a.team!==b.team) + 0.15*(a.night!==b.night) + 0.5*(a.movement!==b.movement)
        + (a.speed===null || b.speed===null ? 0 : Math.abs(a.speed-b.speed)*0.5);
}
function predictions(f,train,B) {
    const base=linear(vector(f),B);
    const nearest=train.map(r=>({r,d:distance(f,r.f)})).sort((a,b)=>a.d-b.d).slice(0,6);
    const correction=new Float64Array(keys.length);
    let total=0;
    for(const {r,d} of nearest) {
        const weight=1/(0.35+d)**2;
        const fit=linear(r.x,B);
        for(let j=0;j<keys.length;j++) correction[j]+=weight*(r.y[j]-fit[j]);
        total+=weight;
    }
    // Retain the fitted mass slope. Transfer only deviations from that slope.
    function scores(share) {
        return keys.map((key,j)=>{
            const score=base[j]+f.offset[j]+share*correction[j]/total;
            const ceiling=points.ceilings[f.plan]?.[key] ?? 100;
            return Math.max(0,Math.min(ceiling,Math.round(10*score)/10));
        });
    }
    return {formula:scores(0), relatives:scores(1), blend:scores(0.5)};
}
function labelled(values) {return Object.fromEntries(keys.map((k,i)=>[k,values[i]]))}
function errors(folds,method) {
    const absolute=keys.map((_,i)=>mean(folds.map(r=>Math.abs(r[method][i]-r.actual[i]))));
    return {method,mae:mean(absolute.slice(0,6)),subMae:mean(absolute.slice(6)),perRating:labelled(absolute.map(round))};
}
export function validate() {
    const folds=rows.map(r=>{
        const train=rows.filter(other=>other!==r);
        const actual=r.y.map((y,i)=>round(y+r.f.offset[i]));
        return {name:r.name,logKg:r.f.logKg,actual,...predictions(r.f,train,coefficients(train))};
    });
    const results=['formula','relatives','blend'].map(m=>errors(folds,m)).sort((a,b)=>a.mae-b.mae);
    const best=results[0].method;
    const residual=(r,i)=>r[best][i]-r.actual[i];
    const bands=Object.entries(Object.groupBy(folds,r=>Math.floor(r.logKg))).map(([power,group])=>({
        power:+power,n:group.length,bias:Object.fromEntries(head.map((k,i)=>[k,round(mean(group.map(r=>residual(r,i))))]))
    })).sort((a,b)=>a.power-b.power);
    const x0=mean(folds.map(r=>r.logKg));
    const slopes=Object.fromEntries(head.map((k,i)=>[k,round(mean(folds.map(r=>(r.logKg-x0)*residual(r,i)))/mean(folds.map(r=>(r.logKg-x0)**2)))]));
    const ranked=folds.map(r=>{
        const abs=head.map((_,i)=>Math.abs(residual(r,i)));
        const i=abs.indexOf(Math.max(...abs));
        return {name:r.name,mae:round(mean(abs)),largest:head[i],actual:r.actual[i],predicted:r[best][i],
            roster:labelled(r.actual),ruler:labelled(r[best])};
    }).sort((a,b)=>b.mae-a.mae);
    return {best,results,slopes,bands,ranked};
}
const B=coefficients(rows);
function estimate(f,method) {
    const scores=predictions(f,rows,B)[method];
    assert.ok(scores,'Choose a cross-validated method');
    return labelled(scores);
}
function ratings(scores) {
    const take=cols=>Object.fromEntries(cols.map(k=>[k,scores[k]]));
    return {...take(head),substats:take(sub)};
}
// Only for reproducing the frozen part-one packet. No new scores are
// imported into the regression or its leave-one-out comparison.
export const originalRate=(animal,method)=>ratings(estimate(features(animal),method));

function prepare(input,method,record) {
    const animal=reviewInput(input);
    const f=features(animal);
    const scores=estimate(f,method);
    let last=record && animal!==input ? estimate(features(input),method) : {...scores};
    function mark(rule) {
        if(!record) return;
        for(const k of keys) if(last[k]!==scores[k]) record(rule,animal.name,k,last[k],scores[k]);
        last={...scores};
    }
    mark('Reviewed inputs');
    const peak=peakKmh(animal);
    if(f.speed!==null && peak===null) {
        f.speed=null;
        Object.assign(scores,estimate(f,method));
    }
    mark('Travel records');
    if(['cruise','sprint'].includes(f.movement) || f.mechanism==='glide') {
        // Remove both the table bonus and the learned movement effect from
        // turns. The navigation allowance also applies to a sustained glide.
        const glide=f.mechanism==='glide';
        const neutral=features({...animal,speed_mps:peak===null?null:animal.speed_mps,
            movement:['cruise','sprint'].includes(f.movement)?'ordinary':f.movement,
            equipment:glide?f.weapon+' '+f.protection:animal.equipment});
        const ordinary=estimate(neutral,method);
        for(const k of ['agility','maneuverability']) scores[k]=ordinary[k];
        if(f.movement==='cruise' || glide) {
            for(const k of ['stamina','endurance']) scores[k]=Math.min(100,
                Math.max(ordinary[k],scores[k])+(glide?points.mechanism.navigation[3]:0));
        }
    }
    turning(animal,scores,f);
    mark('Gait and turning');
    locomotion(animal,scores,f);
    mark(peak===null?'Build and weight':'Measured speed');
    equipment(scores,f);
    mark('Equipment');
    passive(animal,scores,f);
    mark('Passive bodies');
    minds(animal,scores);
    mark('Minds and waterfowl');
    capRatings(animal,scores);
    mark('Class ceilings');
    return {animal,scores,f,mark};
}

export function rateAll(animals,method='relatives',record) {
    const drafts=animals.map(a=>prepare(a,method,record));
    // Later batches may learn from earlier relatives, never the other way around.
    for(const family of Object.values(Object.groupBy(drafts,d=>genus(d.animal)))) {
        const previous=[];
        for(const batch of Object.values(Object.groupBy(family,d=>d.animal.since ?? 11))) {
            relatives(batch,previous);
            for(const {animal,scores} of batch) previous.push({...animal,...scores});
        }
    }
    return drafts.map(d=>{
        d.mark('Relatives');
        farm(d.animal,d.scores);
        d.mark('Farm animals');
        return ratings(d.scores);
    });
}

// These are changes to observations, not scores. The two original block
// files stay available for the before/after replay.
export function reviewInput(a) {
    if(a.scientific_name==='Inia geoffrensis' && a.movement==='slowSwim') return {...a,movement:'ordinary'};
    if(a.scientific_name==='Berardius bairdii' && a.equipment==='bite blubber sonar') return {...a,equipment:'none blubber sonar'};
    return a;
}

export function* profiles() {
    for(const block of 'ABCDJ') yield* read('profiles/'+block+'/animals.json');
}

// Single-row callers use the same sibling inputs as the batch. Keep only
// predictors, never the saved ratings, text or pictures.
let siblings;
export function rate(animal,method='relatives') {
    siblings??=Object.groupBy(Array.from(profiles(),a=>{
        const {name,since,scientific_name,type,plan,equipment,movement,traits,isSocial,isNocturnal,weight_kg,speed_mps,sources}=a;
        return {name,since,scientific_name,type,plan,equipment,movement,traits,isSocial,isNocturnal,weight_kg,speed_mps,
            sources:{speed_mps:sources.speed_mps}};
    }),genus);
    const peers=(siblings[genus(animal)]??[]).filter(a=>a.name!==animal.name);
    return rateAll([animal,...peers],method)[0];
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const {ranked,...report}=validate();
    save('validation.json',report);
    save('held-out.json',ranked);
    console.table(report.results.map(r=>({method:r.method,mae:round(r.mae),subMae:round(r.subMae),...Object.fromEntries(head.map(k=>[k,r.perRating[k]]))})));
    console.table(report.bands.map(b=>({kg:'1e'+b.power,n:b.n,...b.bias})));
    console.log('Signed points per decade',report.slopes);
    console.table(ranked.slice(0,30).map(({name,mae,largest,actual,predicted})=>({name,mae,largest,actual,predicted})));
}
