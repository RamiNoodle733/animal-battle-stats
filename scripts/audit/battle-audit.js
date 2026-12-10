#!/usr/bin/env node
'use strict';
// Accuracy audit for the ratings and the who-would-win engine.
//
//   node scripts/audit/battle-audit.js                 summary, exit 1 on any problem
//   node scripts/audit/battle-audit.js --verbose       list every flag
//   node scripts/audit/battle-audit.js --baseline REF  also run the engine and data of a
//                                                      git ref (e.g. f1e50bbb) and print
//                                                      the before/after table
//   node scripts/audit/battle-audit.js --json FILE     write the full result as JSON
//
// What it checks:
//   1. the stats: missing or out-of-range values, and attack/defense against what the
//      animal's size and body plan predict (scripts/audit/archetypes.js)
//   2. every 1 v 1 pair: a number comes out, both sides add up to 100%, draws,
//      and lighter animals favoured over ones at least 10 times heavier
//   3. groups: more fighters never hurt, no sudden jumps, same result either way round
//   4. the optional arenas (land, deep water): the animal more at home never does worse
//   5. the reference set of known matchups (scripts/audit/reference-matchups.js)
// The animals carry their battle traits (data/battle-traits.json) the way the site hands
// them to the engine; the baseline run is the site as it was, without traits.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const checks = require('./checks');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const verbose = flag('--verbose');
const { pct } = checks;

function run(engine, rawRoster, human, equipped = true) {
    const roster = equipped ? checks.equip(rawRoster) : rawRoster;
    const byName = checks.fighters(rawRoster, human, equipped);
    return {
        engine: engine.VERSION,
        animals: roster.length,
        dataProblems: checks.dataProblems(roster),
        traitProblems: equipped ? checks.traitProblems(roster) : [],
        statFlags: checks.statFlags(roster),
        pairs: checks.pairChecks(engine, roster),
        upsets: checks.upsets(engine, roster),
        groups: checks.groupChecks(engine, checks.panelPairs(byName)),
        arenas: engine.ARENAS ? checks.arenaChecks(engine, roster) : null,
        arenaAnchors: engine.ARENAS ? checks.arenaAnchors(engine, byName) : [],
        reference: checks.referenceResults(engine, byName),
        anchors: checks.groupAnchors(engine, byName),
        famous: checks.famousTable(engine, byName)
    };
}

// The engine, roster and Human as they were at a git ref.
function loadBaseline(ref) {
    const show = (file) => execFileSync('git', ['show', `${ref}:${file}`], { cwd: checks.ROOT, maxBuffer: 1 << 28 }).toString();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-audit-'));
    const enginePath = path.join(dir, 'battle-engine.js');
    fs.writeFileSync(enginePath, show('js/battle-engine.js'));
    return { engine: require(enginePath), roster: JSON.parse(show('animal_stats.json')), human: checks.loadHuman(show('astro/src/scripts/human.js')) };
}

function summary(result, title) {
    const lines = [];
    const say = (text) => lines.push(text);
    const unexplained = result.upsets.filter((row) => !row.reason);
    const anchorsOff = result.anchors.filter((row) => !row.ok);
    say(`${title}: engine ${result.engine}, ${result.animals} animals`);
    say(`  data problems            ${result.dataProblems.length}`);
    say(`  trait problems           ${result.traitProblems.length}`);
    say(`  stats out of line        ${result.statFlags.length}`);
    say(`  1 v 1 pairs checked      ${result.pairs.pairs}`);
    say(`    not a number           ${result.pairs.notFinite.length}`);
    say(`    sides not adding up    ${result.pairs.asymmetric.length}`);
    say(`    draws (shown as 50%)   ${result.pairs.draws.length}`);
    say(`    at the 1% / 99% limit  ${result.pairs.atLimit}`);
    say(`  lighter side clearly favoured over one 10x heavier: ${result.upsets.length} (${unexplained.length} without a reason)`);
    say(`  group checks on ${result.groups.pairs} pairs`);
    say(`    chance falls as a side grows   ${result.groups.drops.length}`);
    say(`    sudden jumps                   ${result.groups.jumps.length}`);
    say(`    differs when sides are swapped ${result.groups.asymmetric.length}`);
    say(`    N v N differs from 1 v 1       ${result.groups.evenNumbersDiffer.length}`);
    if (result.arenas) {
        say(`  arena checks on ${result.arenas.pairs} pair settings`);
        say(`    not a number / sides not adding up  ${result.arenas.notFinite.length} / ${result.arenas.asymmetric.length}`);
        say(`    equally at home but not neutral     ${result.arenas.sameLevelDiffers.length}`);
        say(`    more at home yet worse off          ${result.arenas.homeWorse.length}`);
        say(`    arena anchors outside their band    ${result.arenaAnchors.filter((row) => !row.ok).length} of ${result.arenaAnchors.length}`);
    }
    say(`  known matchups: ${result.reference.wrong.length} wrong winners of ${result.reference.rows.length}, mean error ${(result.reference.meanError * 100).toFixed(1)} points (${(result.reference.meanErrorClose * 100).toFixed(1)} on the close ones)`);
    say(`  group anchors outside their band: ${anchorsOff.length} of ${result.anchors.length}`);
    if (verbose) {
        for (const text of result.dataProblems) say(`    data: ${text}`);
        for (const text of result.traitProblems) say(`    trait: ${text}`);
        if (result.arenas) for (const text of [...result.arenas.sameLevelDiffers, ...result.arenas.homeWorse].slice(0, 40)) say(`    arena: ${text}`);
        for (const row of result.arenaAnchors.filter((item) => !item.ok)) say(`    arena anchor: ${row.left} vs ${row.right} (${row.arena}): ${pct(row.chance)}, expected ${pct(row.low)} to ${pct(row.high)} (${row.note})`);
        for (const row of result.statFlags) say(`    stat: ${row.name}${row.stat ? ` ${row.stat} ${row.value}, expected about ${row.expected} (${row.group}, ${row.weight_kg} kg)` : `: ${row.problem}`}`);
        for (const row of unexplained) say(`    upset: ${row.light} beats ${row.heavy} (${row.times}x heavier) ${pct(row.chance)}`);
        for (const text of [...result.groups.drops, ...result.groups.jumps].slice(0, 40)) say(`    group: ${text}`);
        for (const row of result.reference.wrong) say(`    wrong winner: ${row.left} vs ${row.right}: model ${pct(row.chance)}, reference ${pct(row.target)} (${row.basis})`);
        for (const row of anchorsOff) say(`    anchor: ${row.leftCount} ${row.left} vs ${row.rightCount} ${row.right}: ${pct(row.chance)}, expected ${pct(row.low)} to ${pct(row.high)} (${row.note})`);
    }
    return lines.join('\n');
}

function failures(result) {
    const arenas = result.arenas ? result.arenas.notFinite.length + result.arenas.asymmetric.length + result.arenas.sameLevelDiffers.length + result.arenas.homeWorse.length : 0;
    return result.dataProblems.length + result.traitProblems.length + arenas + result.arenaAnchors.filter((row) => !row.ok).length
        + result.statFlags.length + result.pairs.notFinite.length + result.pairs.outOfRange.length
        + result.pairs.asymmetric.length + result.upsets.filter((row) => !row.reason).length
        + result.groups.notFinite.length + result.groups.drops.length + result.groups.jumps.length + result.groups.asymmetric.length + result.groups.evenNumbersDiffer.length
        + result.anchors.filter((row) => !row.ok).length;
}

const side = (name, count) => (count > 1 ? `${count.toLocaleString('en-US')} x ${name}` : name);
function famousMarkdown(before, after) {
    const rows = ['| Matchup | Before | After |', '|---|---|---|'];
    after.famous.forEach((now, index) => {
        const then = before.famous[index];
        const cell = (row) => (row.winner === 'Draw' ? 'Draw' : `${row.winner} ${pct(row.winner === row.left ? row.chance : 1 - row.chance)}`);
        rows.push(`| ${side(now.left, now.leftCount)} vs ${side(now.right, now.rightCount)} | ${cell(then)} | ${cell(now)} |`);
    });
    return rows.join('\n');
}

const current = run(require(path.join(checks.ROOT, 'js', 'battle-engine.js')), require(path.join(checks.ROOT, 'animal_stats.json')), checks.loadHuman());
let baseline = null;
if (option('--baseline')) {
    const old = loadBaseline(option('--baseline'));
    baseline = run(old.engine, old.roster, old.human, false);
    console.log(summary(baseline, `Before (${option('--baseline')})`));
    console.log('');
}
console.log(summary(current, 'Now'));
if (baseline) {
    console.log('');
    console.log(famousMarkdown(baseline, current));
}
if (option('--json')) fs.writeFileSync(option('--json'), `${JSON.stringify({ baseline, current }, null, 2)}\n`);
const failed = failures(current);
if (failed) {
    console.log(`\n${failed} problem${failed === 1 ? '' : 's'} to fix. Run with --verbose for the list.`);
    process.exit(1);
}
console.log('\nNo problems found.');
