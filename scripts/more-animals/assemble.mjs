import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {pathToFileURL} from 'node:url';
import audit from '../audit/checks.js';
import engine from '../../js/battle-engine.js';
import {fight} from '../../astro/src/lib/extreme-diff.mjs';
import {existing, old, read, save, slug, write} from './source.mjs';
import {profiles, rateAll, reviewInput} from './ruler.mjs';
import {controls, daily, firstBets} from './replay.mjs';
import {head, keys} from './traits.mjs';
import {clocks, fit, peakKmh, round} from './scale.mjs';

const value = (a, k) => a[k] ?? a.substats[k];

// Reserve every title before considering aliases. The input order is the
// shortlist order, so the first claimant keeps a shared alternate spelling.
export function resolveAliases(rows) {
    const owners = new Map(existing);
    for (const a of rows) {
        const title = slug(a.name);
        assert.ok(title && !owners.has(title), 'Occupied title ' + a.name);
        owners.set(title, a.name);
    }
    const dropped = [];
    for (const a of rows) {
        a.other_names = a.other_names.filter(word => {
            const key = slug(word);
            assert.ok(key, a.name);
            if (owners.has(key)) {
                dropped.push({word, from:a.name, kept:owners.get(key)});
                return false;
            }
            owners.set(key, a.name);
            return true;
        });
    }
    return dropped;
}

// Keep only each animal's largest move in the top ten for each stage.
function tracker() {
    const stages = new Map();
    function record(rule, name, k, from, to) {
        if (from === to) return;
        if (!stages.has(rule)) stages.set(rule, {names:new Set(), top:[]});
        const {names, top} = stages.get(rule);
        names.add(name);
        const delta = round(Math.abs(to - from));
        const prior = top.findIndex(r => r.name === name);
        if (prior >= 0 && top[prior].delta >= delta) return;
        if (prior >= 0) top.splice(prior, 1);
        top.push({name, k, from, to, delta});
        top.sort((x, y) => y.delta - x.delta);
        if (top.length > 10) top.pop();
    }
    return {record, stages};
}

export function assemble() {
    const {record, stages} = tracker();
    const drafts = [...profiles()];
    const shortlist = read('list.json').concat(read('profiles/J/list.json'));
    assert.equal(drafts.length, shortlist.length);
    const scores = rateAll(drafts, read('validation.json').best, record);
    const ids = new Set(old.map(a => a._id));
    const animals = drafts.map((a, i) => {
        const row = shortlist[i];
        assert.deepEqual([a.name, a._id, a.scientific_name, a.type], [row.name, row.absId, row.species, row.kind]);
        assert.ok(!ids.has(a._id), a.name);
        ids.add(a._id);
        for (const k of keys) record('Overall', a.name, k, value(a, k), value(scores[i], k));
        return {...reviewInput(a), ...scores[i]};
    });
    const dropped = resolveAliases(animals);
    return {animals, drafts, stages, dropped};
}

const count = results => results.reduce((n, r) => n + Number(r.expected === r.end), 0);
const withRows = (roster, rows) => {
    const db = new Map(roster);
    for (const a of rows) db.set(a.name, a);
    return db;
};
function duel(db, name, foe) {
    assert.ok(db.has(name) && db.has(foe) && name !== foe, name + ' vs ' + foe);
    return fight(engine, db.get(name), db.get(foe), 'neutral');
}

function explainFlip(prior, current, name, foe) {
    const effects = [name, foe].flatMap(who => engine.FACTORS.map(({key, weight}) => {
        const from = prior.get(who)[key], to = current.get(who)[key];
        return {who, key, from, to, size:weight * Math.abs(to - from)};
    })).sort((a, b) => b.size - a.size);
    const a = current.get(effects[0].who);
    const reason = a.speed_mps && peakKmh(a) === null ? 'The speed observation did not qualify as a peak. ' : '';
    const changes = effects.filter(e => e.who === a.name && e.size > 0).slice(0, 2);
    return reason + a.name + ' changed most on ' + changes.map(e => e.key + ' (' + e.from + ' → ' + e.to + ')').join(' and ') + '.';
}

export function replay({animals, drafts}) {
    const live = audit.fighters(old, audit.loadHuman());
    const prior = withRows(live, drafts), current = withRows(live, animals);
    assert.equal(current.size, live.size + animals.length);
    const {baseline, pools} = controls(live, current);
    const fixtures = read('first-40.json');
    const first = firstBets(fixtures, live, withRows(live, fixtures));
    const refit = rateAll(fixtures);
    const rescored = firstBets(fixtures, live, withRows(live, fixtures.map((a, i) => ({...a, ...refit[i]}))));
    const revised = firstBets(animals.slice(0, fixtures.length), live, current);
    assert.equal(first.length, 400);
    for (const [i, r] of first.entries()) {
        assert.equal(r.end, r.expected, r.name + ' / ' + r.foe);
        assert.equal(rescored[i].end, r.end, 'Original inputs changed winner for ' + r.name + ' / ' + r.foe);
        assert.equal(revised[i].end, r.end, 'Revised inputs changed winner for ' + r.name + ' / ' + r.foe);
    }
    const groups = {}, misses = [], flips = [], close = [];
    for (const block of 'ABCDEJ') {
        const bets = read(block === 'E' ? 'bets-30.json' : 'profiles/' + block + '/bets.json');
        assert.equal(bets.length, block === 'E' ? 30 : block === 'J' ? 40 : 60);
        let agreed = 0;
        for (const {name, foe, expected, group} of bets) {
            const was = duel(prior, name, foe);
            const {end, percent} = duel(current, name, foe);
            const result = {block, name, foe, expected, end, percent};
            if (end === expected) agreed++;
            else misses.push(result);
            if (end !== was.end) flips.push({...result, before:was.percent, reason:explainFlip(prior, current, name, foe)});
            if (group === 'close') close.push(result);
        }
        groups[block] = agreed;
    }
    assert.ok(groups.J >= 38, 'Check the Japan predictions');
    assert.ok(groups.E >= 28, 'Check the new neutral predictions');
    const roster = [...old.map(a => live.get(a.name)), ...animals];
    const {summary} = daily(roster, animals, pools);
    return {references:baseline.length, first:count(first), refit:count(rescored), revised:count(revised),
        groups, misses, flips, close, summary};
}

export function* rankings(animals) {
    const roster = [...old, ...animals];
    for (const k of keys) {
        const ranked = roster.toSorted((a, b) => value(b, k) - value(a, k) || a.name.localeCompare(b.name, 'en'));
        const display = a => (a.plan ? '+ ' : '') + a.name + ' ' + value(a, k);
        yield {k, high:ranked.slice(0, 15).map(display), low:ranked.slice(-15).reverse().map(display)};
    }
}

const rules = {
    'Reviewed inputs':'The Amazon river dolphin record describes travel and explicitly notes tight turns. It uses ordinary swimming. Baird’s beaked whale draws in prey by suction. The profile documents scraping, so it no longer gets a gripping bite.',
    'Travel records':'Use the missing-speed fit for non-peak records in all 18 columns. Retain the value, original units and citation. Only a recorded run, pursuit, burst or escape qualifies here.',
    'Gait and turning':'Use ordinary turns for sprint, cruise and glide. Cruise keeps its endurance and gliding uses the navigation stamina allowance. Limit hovering to the best turns and senses of its own plan. Limit squid turns to the best existing squid. Very slow bodies get at most 8 agility and no pursuit attack without a weapon.',
    'Measured speed':'Convert m/s to km/h. Fit a separate saturating curve per medium. Keep the score at or below the lowest positive speed score of any faster old animal in that medium. Apply no build or sprint bonus.',
    'Build and weight':'Use the median of up to six old speeds nearest in log mass in the same medium and body plan. Separate eels and armored fish from other predatory fish, and slow swimmers from pursuit swimmers. Prefer a matching gait with three or more examples. Exclude sprinters for ordinary movers when at least three other peers remain. If the plan is absent, use the medium and gait. Land tortoises stop at 5 and the very slow invertebrates use the existing bivalve limit of 2.',
    'Equipment':'Remove the shell bonus from special and abilities, keeping its defense. Sort positive weapon, protection and mechanism bonuses by size and add the first in full, the second at half and the third at one quarter. Apply the discount even to a previously saturated score.',
    'Passive bodies':'Unarmed soft or stationary feeders use at most 35 special and abilities. Apply the existing bivalve limits to their senses and cognition. A venomous cone snail keeps its weapon.',
    'Minds and waterfowl':'Limit non-parrot and non-crow birds to 60 intelligence, crabs and lobsters to 25, and squid to the highest old squid. Keep insects and arachnids inside their own observed ranges. Waterfowl get within four stamina points of Goose.',
    'Class ceilings':'Cap each headline at the old maximum for its type. With fewer than five references use the global maximum less five. Bound secondary ratings by the roster, and turns, endurance, tactics, senses and abilities by their class when represented.',
    'Relatives':'Use the old genus as a guide. Old scores can conflict, so fall back to their median when the intervals do not intersect. Enforce a spread of 5 for intelligence and 12 for other headlines between new relatives, breeds included. Only attack and defense can spread further and only at a twofold or greater mass difference. Move the corresponding secondary rating with its headline.',
    'Farm animals':'Cow, sheep and goat are bred for milk, meat and wool. Lower attack to 0.72 and defense to 0.84 of their wild relatives, the step between our own Llama and a Red Deer or Reindeer of its weight.',
};

const missReasons = {
    'African forest elephant':'The 2,000 kg profile has little mass advantage over the 1,800 kg hippo and lower attack and defense.',
    'Earthworm':'The estimated 5 g worm is 125 times the 0.04 g ladybug. The unchanged engine still rewards that mass even at zero attack.',
    'Golden lion tamarin':'The 620 g primate outweighs the 350 g owl, and neutral fights give the owl no surprise attack.'
};

export function report({animals, drafts, stages, dropped}, results) {
    const {references, first, refit, revised, groups, misses, flips, close, summary} = results;
    const recorded = animals.filter(a => a.speed_mps > 0);
    const changed = fields => animals.filter((a, i) => fields.some(k => value(a, k) !== value(drafts[i], k))).length;
    const lines = ['# One ruler for the ' + animals.length + ' additions', '',
        'Rebuild offline with `node scripts/more-animals/assemble.mjs`. Run `node scripts/more-animals/check.mjs --verify` for the frozen part-one packet. The 347 reference profiles and battle engine are unchanged.', '',
        '## What moved', '',
        'Against the five drafts, ' + changed(head) + ' animals changed at least one headline rating and ' + changed(['speed']) + ' changed speed. Each rule counts animals changed at that step, including intermediate changes. The overall row uses final ratings. The examples give the ten largest moves per row, at most one per animal.', '',
        '| Rule | Animals | Largest changes, before to after |', '|---|---:|---|'];
    for (const rule of ['Overall', ...Object.keys(rules)]) {
        const stage = stages.get(rule);
        const examples = stage?.top.map(x => x.name + ' ' + x.k + ' ' + x.from + ' → ' + x.to).join(', ');
        lines.push('| ' + rule + ' | ' + (stage?.names.size ?? 0) + ' | ' + (examples ?? '') + ' |');
    }
    lines.push('', ...Object.entries(rules).map(([k, text]) => '- **' + k + '** ' + text), '',
        '## Readings and uncertainty', '',
        recorded.filter(a => peakKmh(a) !== null).length + ' of ' + recorded.length + ' recorded speeds qualify. The rest retain their evidence but use the build median. ' +
        animals.filter(a => a.unsure).length + ' profiles flag at least one uncertain input. ' + animals.filter(a => a.sources.weight_kg.source === 'memory').length + ' masses are estimates.', '',
        'The old data store m/s. For each medium fit 100 × (1 − exp(−k × km/h)) using the median k implied by individual measurements. The fitted curve resists outliers. The separate faster-animal ceiling can flatten it. Nine old speed scores are zero, including Musk Ox with a recorded pace. Zero scores provide no usable rating anchor.', '',
        '| Medium | Usable pairs | k |', '|---|---:|---:|',
        ...Object.entries(clocks).map(([m, rows]) => '| ' + m + ' | ' + rows.length + ' | ' + fit(rows).toFixed(6) + ' |'), '',
        'The fixed dogs already range from 55 to 70 intelligence across breeds, and Goose has 67 against the new bird limit of 60. The new relatives must agree with one another. Slow worm is a lizard and Silkworm represents an adult moth. Neither uses the passive worm limits.', '',
        'The shortlist supplied the order. All ' + (old.length + animals.length) + ' titles were reserved first. Existing aliases were retained, then new aliases were assigned in list order. ' +
        animals.reduce((n, a) => n + a.other_names.length, 0) + ' new aliases remain. ' + dropped.length + ' claims dropped.',
        ...dropped.map(d => '- ' + d.word + ' stays with ' + d.kept + ' and was removed from ' + d.from + '.'), '',
        '## Fight replay', '',
        'A through D matched ' + [...'ABCD'].reduce((n, b) => n + groups[b], 0) + '/240 (' + [...'ABCD'].map(b => b + ' ' + groups[b] + '/60').join(', ') +
        '). The extra set matched ' + groups.E + '/30. Japan matched ' + groups.J + '/40. All bets were saved before play. The five close predictions below show the first animal’s win probability.', '',
        ...close.map(r => '- ' + r.name + ' vs ' + r.foe + ' ' + r.percent + '%, expected ' + r.expected + ', got ' + r.end + '.'), '',
        'The original 40 matched ' + first + '/400 on the first fit, ' + refit + '/400 when rescored and ' + revised + '/400 with the revised inputs. All ' + references + ' reference probabilities, both opponent pools and the first 16 daily lineups matched the pinned values.', '',
        '### Misses', '', ...misses.map(r => '- ' + r.name + ' vs ' + r.foe + ' expected ' + r.expected + ', got ' + r.end + ' at ' + r.percent + '%. ' + (missReasons[r.name] ?? 'Review this pairing.')), '',
        '### Winner changes from the four drafts', '',
        'The 240 earlier bets changed winner ' + flips.filter(r => r.block !== 'E').length + ' times. Set E compares the 30 extra bets using the drafts and the final ruler.', '',
        ...flips.map(r => '- Set ' + r.block + ', ' + r.name + ' vs ' + r.foe + ' ' + r.before + '% → ' + r.percent + '%. ' + r.reason), '',
        '### Daily opponents', '', '| Set | Matchups | Old close wins | Combined | Gained answers | Lost answers |', '|---|---:|---:|---:|---:|---:|',
        ...['all','land','water','first200'].map(k => {
            const s = summary[k];
            return '| ' + [k, s.count, s.before, s.after, s.improved, s.lost].join(' | ') + ' |';
        }), '', 'The 200 distinct opponents include two water practice rounds as in part one. Each original close winner was checked by name. Extra answers are an offline result. Returning players were not measured.', '',
        '## Mixed rankings', '',
        'A plus marks a new animal. Ties use alphabetical order from the top. Review caught sprint and hover inflating turns, ordinary travel depressing a river dolphin and a suction feeder near the attack leaders. The rules and two input classifications above address them. The old zero speed scores stay unchanged.', '');
    for (const {k, high, low} of rankings(animals)) {
        lines.push('### ' + k, '', '| Rank | Highest | Lowest |', '|---:|---|---|',
            ...high.map((h, i) => '| ' + (i + 1) + ' | ' + h + ' | ' + low[i] + ' |'), '');
    }
    return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const built = assemble();
    save('animals.json', built.animals);
    const results = replay(built);
    write('ruler-changes.md', report(built, results));
    console.log('Profiles', built.animals.length, 'dropped aliases', built.dropped.length);
    console.log(results);
    for (const {k, high, low} of rankings(built.animals)) {
        console.log(k + ' highest', high.join(', '));
        console.log(k + ' lowest', low.join(', '));
    }
}
