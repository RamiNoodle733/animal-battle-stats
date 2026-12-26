// The rules of an endless run, played by the real engine on the real animals (made/data.js: run build.mjs first).
import assert from 'node:assert/strict';
import test from 'node:test';
import engineModule from '../../js/battle-engine.js';
import { toModel } from '../../astro/src/scripts/fighter.js';
import { pools, roster } from '../made/data.js';
import { HAND, LIVES, NOBODY, REST, answers, canFight, closestTo, deal, fight, newRun, nothing, opened, settle, titleOf, zoneFrom } from '../src/run.mjs';

const engine = engineModule || globalThis.ABSBattleEngine;
const field = { engine, pools, models: { land: new Map(), water: new Map() } };
for (const animal of roster) for (const arena of ['land', 'water']) if (canFight(animal, arena)) field.models[arena].set(animal.s, toModel(animal));
const known = new Set(roster.map(({ s }) => s));
const result = (round, slug) => (slug ? fight(engine, field.models[round.arena].get(slug), field.models[round.arena].get(round.slug), round.arena) : NOBODY);

function play(seed, pick, most = 60) {
    let run = newRun(seed);
    const rounds = [];
    while (run.lives > 0 && run.fights < most) {
        const round = deal(run, field);
        const slug = pick(run, round);
        const outcome = settle(run, round, slug, result(round, slug));
        rounds.push({ round, slug, outcome, before: run });
        run = outcome.run;
    }
    return { run, rounds };
}
const best = (run, round) => closestTo(run, round, field).slug;

test('every fight can be won inside the gold zone, by typing and by tapping one of six cards', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
        for (const { round, before } of play(seed, best).rounds) {
            assert.equal(new Set(round.hand).size, HAND);
            assert.ok(!round.hand.includes(round.slug));
            assert.ok(round.hand.every((slug) => !before.used.includes(slug) && field.models[round.arena].has(slug)));
            const ends = round.hand.map((slug) => result(round, slug));
            assert.ok(ends.some(({ end, hp }) => end === 'win' && hp <= round.zone), `${round.slug}: no card lands`);
            assert.ok(ends.some(({ end, hp }) => end !== 'win' || hp > round.zone), `${round.slug}: every card lands`);
        }
    }
});

test('the same run always gets the same fights', () => {
    const once = play('same', best).rounds.map(({ round }) => round);
    assert.deepEqual(play('same', best).rounds.map(({ round }) => round), once);
    assert.notDeepEqual(play('other', best).rounds.map(({ round }) => round), once);
});

test('the gold zone only gets smaller, and nobody meets the same opponent twice in a row', () => {
    const zones = Array.from({ length: 40 }, (_, at) => zoneFrom(at + 1));
    assert.deepEqual(zones, zones.toSorted((a, b) => b - a));
    const { rounds } = play('long', best);
    rounds.forEach(({ round }, index) => assert.notEqual(round.slug, rounds[index - 1]?.round.slug));
});

test('a miss costs a life, a very close win gives one back, and three misses end the run', () => {
    const { run, rounds } = play('nobody', () => null);
    assert.equal(rounds.length, LIVES);
    assert.equal(run.score, 0);
    const round = deal(newRun('x'), field);
    const hurt = { ...newRun('x'), lives: 1 };
    const close = settle(hurt, round, 'lynx', { end: 'win', hp: 4, points: 97, grade: 'extreme' });
    assert.deepEqual([close.healed, close.run.lives, close.points], [true, 2, 97]);
    assert.equal(settle(newRun('x'), round, 'lynx', { end: 'win', hp: 4, points: 97, grade: 'extreme' }).run.lives, LIVES);
    assert.equal(settle(hurt, { ...round, zone: 15 }, 'lynx', { end: 'win', hp: 9, points: 92, grade: 'extreme' }).healed, false);
    const easy = settle(hurt, { ...round, zone: 50 }, 'lynx', { end: 'win', hp: 51, points: 50, grade: 'mid' });
    assert.deepEqual([easy.landed, easy.run.lives, easy.points], [false, 0, 0]);
});

test('an animal that fought rests, then may come back', () => {
    const { rounds } = play('rest', best);
    rounds.forEach(({ slug }, index) => assert.ok(!rounds.slice(Math.max(0, index - REST), index).some((one) => one.slug === slug)));
});

test('somebody who only taps at random is out after a few fights, and a careful player goes much further', () => {
    const middle = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];
    const seeds = Array.from({ length: 40 }, (_, index) => `player ${index}`);
    let roll = 7;
    const any = () => { roll = (roll * 16807) % 2147483647; return roll / 2147483647; };
    const random = middle(seeds.map((seed) => play(seed, (_, round) => round.hand[Math.floor(any() * HAND)]).run.fights));
    const careful = middle(seeds.map((seed) => play(seed, (run, round) => {
        const good = answers(run, round.slug, round.arena, field).filter(({ slug, end, hp }) => round.hand.includes(slug) && end === 'win' && hp <= round.zone);
        return any() < 0.8 && good.length ? good[0].slug : round.hand[Math.floor(any() * HAND)];
    }).run.fights));
    // Goes by weight alone: the lightest card that is at least as heavy as the opponent.
    const weight = new Map(roster.map(({ s, w }) => [s, w]));
    const scales = middle(seeds.map((seed) => play(seed, (_, round) => round.hand.toSorted((a, b) => weight.get(a) - weight.get(b)).find((slug) => weight.get(slug) >= weight.get(round.slug)) || round.hand[0]).run.fights));
    console.log(`a random player reaches fight ${random}, one who goes by weight fight ${scales}, one who mostly knows fight ${careful}`);
    assert.ok(random >= 3 && random <= 12, String(random));
    assert.ok(careful >= random * 1.8, String(careful));
});

test('a kept game opens again, and a broken one is only an empty start', () => {
    const { run } = play('kept', best, 5);
    const saved = { ...nothing(), best: 120, runs: 3, won: ['lynx', 'elk'], run };
    assert.deepEqual(opened(JSON.stringify(saved), known), { ...saved, best: Math.max(120, run.score) });
    for (const text of ['', 'x', 'null', '[]', '{"best":-4,"won":"lynx","run":{"fights":1}}']) assert.deepEqual(opened(text, known), nothing());
    assert.deepEqual(opened('{"won":["lynx","dragon","lynx"]}', known).won, ['lynx']);
    assert.ok(JSON.stringify({ ...saved, won: [...known] }).length < 64 * 1024);
});

test('every end of a run has a title', () => { for (const fights of [0, 3, 4, 7, 12, 20, 34, 500]) assert.ok(titleOf(fights).title); });
