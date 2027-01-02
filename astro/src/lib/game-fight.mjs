import { plural } from '../../../lib/animal-label.mjs';
import { codesWorth, gameCodes, longDay, worded } from './game-codes.mjs';

// Round off arithmetic noise before counting a whole bite or comparing two clocks.
const clean = value => Number(value.toPrecision(13));
export const fullHealth = animal => clean(animal.health * (1 + (animal.armor || 0)));
// What a hit leaves. With armor a hit has endless decimals, and a rest that’s only their noise is nothing.
const after = (left, damage) => left - damage < 1e-6 ? 0 : clean(left - damage);

// Armor in points weakens every hit: an animal with 35 of it takes 100/135 of the damage.
const hurt = ({ plates = 0 }) => 100 / (100 + plates);
// One bite, as the cards say it: a predator's first one is harder, a scavenger's are harder on an animal that's nearly down.
const bite = (animal, other, left, nth) => clean(animal.damage * (nth ? 1 : 1 + (animal.first || 0)) * (left < other.health * (animal.under || 0) ? 1 + animal.last : 1) * hurt(other));
// A game that doesn’t show how fast an animal attacks has no bites a second: then both hit equally often.
const wait = ({ bites = 1, rage, health }, left) => 1 / (bites * (rage && left < health * rage.under ? 1 + rage.faster : 1));

// How many bites it takes when the other one never bites back.
function bitesNeeded(animal, other) {
    let left = fullHealth(other), n = 0;
    while (left > 0) left = after(left, bite(animal, other, left, n++));
    return n;
}

// Both stand still, bite at second 0 and then each at its own speed, until one is down. Bites at the same moment both land.
export function fight(a, b) {
    const sides = [a, b].map((animal) => ({ animal, left: fullHealth(animal), next: 0, hits: [] }));
    let time = 0;
    while (sides.every(({ left }) => left > 0)) {
        time = Math.min(...sides.map(({ next }) => next));
        const landing = sides.map((side, i) => side.next - time < 1e-6 ? bite(side.animal, sides[1 - i].animal, sides[1 - i].left, side.hits.length) : 0);
        sides.forEach((side, i) => { side.left = after(side.left, landing[1 - i]); });
        sides.forEach((side, i) => {
            if (!landing[i]) return;
            side.hits.push({ at: time, left: sides[1 - i].left });
            side.next = time + wait(side.animal, side.left);
        });
    }
    sides.forEach((side, i) => { side.needed = bitesNeeded(side.animal, sides[1 - i].animal); });
    return { sides, time, winner: sides.find(({ left }) => left > 0) || null };
}

// Some animals hit up to `reach` smaller ones with one bite: their game’s update notes say so. What counts as smaller stands
// nowhere, so here it’s less health on the card.
const reachOf = (one, other) => one.reach && other.health < one.health ? one.reach : 1;

// Each standing member has its own clock. Compute all damage before removing
// anyone so a last bite can still land on the same tick as a knockout.
export function packFight(one, other, count, reach = reachOf(one, other)) {
    if (count === 1) return fight(one, other);
    const member = animal => ({ animal, left: fullHealth(animal), next: 0, bites: 0 });
    const solo = { ...member(one), hits: [] };
    const pack = { animal: other, left: clean(count * fullHealth(other)), hits: [] };
    let alive = Array.from({ length: count }, () => member(other));
    let time = 0;
    while (solo.left && alive.length) {
        time = Math.min(solo.next, ...alive.map(a => a.next));
        const strike = solo.next - time < 1e-6;
        const attackers = alive.filter(a => a.next - time < 1e-6);
        const damage = attackers.reduce((sum, a) => sum + bite(other, one, solo.left, a.bites++), 0);
        solo.left = after(solo.left, damage);
        if (strike) {
            // The ones in front, until they fall. Then the next step up.
            for (const a of alive.slice(0, reach)) a.left = after(a.left, bite(one, other, a.left, solo.bites));
            solo.bites++;
            solo.next = time + wait(one, solo.left);
            alive = alive.filter(a => a.left);
            pack.left = clean(alive.reduce((sum, a) => sum + a.left, 0));
            solo.hits.push({ at: time, left: pack.left, standing: alive.length });
        }
        for (const a of attackers) {
            pack.hits.push({ at: time, left: solo.left });
            a.next = time + wait(other, a.left);
        }
    }
    const sides = [solo, pack];
    return { sides, time, winner: sides.find(side => side.left > 0) || null, standing: alive.length };
}

// The fewest of them that win when all attack at once. 0 = not even fifty do.
export const MOST = 50;
export function packNeeded(one, other) {
    for (let n = 1; n <= MOST; n++) if (packFight(one, other, n).sides[1].left) return n;
    return 0;
}
export const packName = (animal, n) => n === 1 ? animal.name : n + ' ' + plural(animal.name);
export const packLink = (one, other, n) => `#${n}-${other.slug}/${one.slug}`;

// For the list: how many of each it takes to beat the best one, the fewest first.
export function packRows([best, ...others]) {
    const rows = new Map();
    for (const animal of others) {
        const n = packNeeded(best, animal);
        if (n) rows.set(n, [...rows.get(n) || [], animal]);
    }
    return [...rows].sort(([a], [b]) => a - b);
}

// Health on the screen: whole numbers, and never 0 while it stands.
export const shown = (left) => left > 0 ? Math.max(1, Math.round(left)) : 0;

export const thresholds = { S: 85, A: 70, B: 50, C: 30, D: 12, F: 0 };
export function tierFor(wins, draws, total) {
    return Object.keys(thresholds).find(tier => (wins + draws / 2) * 100 >= thresholds[tier] * total);
}

// Health times damage. Armor makes the health last longer.
const strength = a => clean(a.health / hurt(a) * (a.dps ?? a.damage));

export function standing(animals) {
    return animals.map(animal => {
        const beats = [], ties = [], losesTo = [];
        for (const other of animals) {
            if (animal === other) continue;
            const { winner } = fight(animal, other);
            const group = !winner ? ties : winner.animal === animal ? beats : losesTo;
            group.push({ slug: other.slug, name: other.name });
        }
        const wins = beats.length;
        const dps = animal.bites == null ? undefined : clean(animal.damage * animal.bites);
        return {
            ...animal, wins, draws: ties.length, losses: losesTo.length, beats, ties, losesTo, dps,
            tier: tierFor(wins, ties.length, animals.length - 1)
        };
    }).sort((a, b) => b.wins - a.wins || strength(b) - strength(a));
}

export function gameRanking(roster, numbers) {
    if (!numbers) return null;
    // An animal that isn’t one of ours fights, too. The page brings its picture, if there is one.
    const guests = Object.keys(numbers.animals).filter(slug => numbers.animals[slug].photo === false);
    const all = [...roster, ...guests.map(slug => ({ slug, biome: 'savanna' }))];
    const timed = all.some(({ slug }) => 'bites' in (numbers.animals[slug] || {}));
    const required = ['health', 'damage', timed ? 'bites' : 'grow'];
    if (!all.every(({ slug }) => required.every(key => {
        const value = numbers.animals[slug]?.[key];
        return Number.isFinite(value) && value > 0;
    }))) return null;
    return standing(all.map(({ slug, name, img, biome }) => { const card = numbers.animals[slug]; return { name, ...numbers.classes?.[card.class], ...card, slug, img, biome }; }));
}

export function firstPair(ranked, added, first) {
    if (first?.length === 2) {
        const pair = first.map(slug => ranked.find(a => a.slug === slug));
        if (pair.every(Boolean)) return pair;
    }
    const newest = ranked.find(a => a.slug === added?.at(-1));
    const bear = ranked.find(a => a.slug === 'polar-bear');
    return newest && bear && newest !== bear ? [newest, bear] : ranked.slice(0, 2);
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const winCount = a => count(a.wins, 'win');
export const rules = 'Worked out from the animals’ own cards: health, damage, bites a second and class. Abilities (F), bleeding, venom and running away aren’t in it.';
export const startHealth = a => a.armor ? `${a.health} + ${clean(fullHealth(a) - a.health)} armor` : String(a.health);

// The part of its health a winner keeps. Under 15% it was close.
const kept = winner => winner.left / fullHealth(winner.animal);
const CLOSE = .15;

// For "Next fight": the close ones among the best 25. In a game where a few hits decide there are hardly any, then the 30 closest.
export function closePairs(ranked) {
    const top = ranked.slice(0, 25);
    const pairs = top.flatMap((a, i) => top.slice(i + 1).flatMap(b => {
        const { winner } = fight(a, b);
        return winner ? [{ pair: [a.slug, b.slug], margin: kept(winner) }] : [];
    })).sort((a, b) => a.margin - b.margin);
    const close = pairs.filter(({ margin }) => margin < CLOSE);
    return (close.length < 30 ? pairs.slice(0, 30) : close).map(({ pair }, i) => i % 2 ? pair.reverse() : pair);
}

export function otherPairs(pairs, a, b) {
    return pairs.filter(([x, y]) => !(x === a && y === b || x === b && y === a));
}

// Only show an upgrade when it beats every cheaper or quicker option by wins.
export function bestBuys(ranked, key = 'price') {
    const buys = [];
    const choices = ranked.filter(a => Number.isFinite(a[key]) && (key === 'price' || a.wins > 0));
    for (const a of choices.sort((a, b) => a[key] - b[key] || b.wins - a.wins)) {
        if (!buys.length || a.wins > buys.at(-1).wins) buys.push(a);
    }
    return buys;
}

const dearest = (ranked, coins) => ranked.filter(({ price }) => price > 0 && price <= coins).sort((a, b) => b.price - a.price)[0];

// What the codes buy a new player, with what the game’s tutorial gives (`start`): the dearest animal, and the strongest one it beats with
// more than half its health left. A closer win could be an answer in the daily fights: they ask who barely beats that one.
export function codesBuy(game, ranked, currency) {
    const { all, sum } = codesWorth(game, currency), { start = 0 } = game;
    const animal = dearest(ranked, sum + start);
    if (!sum || !animal) return null;
    return {
        animal, rival: ranked.find(other => { const { winner } = fight(animal, other); return winner?.animal === animal && kept(winner) > .5; }),
        words: `${all}: ${format(sum)} ${currency}. ${start ? `With the ${format(start)} from the tutorial that’s` : 'That’s'} ${sum + start > animal.price ? 'enough for ' : ''}the ${animal.name}.`
    };
}

// What its makers’ group and the codes give, and the animal that’s enough for. Or what the game itself pays in the first week, and the strongest one for that.
function payWords(game, ranked, currency) {
    const { start, rewards, group, earn } = game, { n, sum } = codesWorth(game, currency);
    const those = `the ${n > 1 ? worded(n) + ' codes' : 'code'} on this page`;
    if (group) {
        const total = group.gives + sum, animal = dearest(ranked, total);
        return [`Join its makers’ Roblox group, ${group.name}: that gives ${format(group.gives)} ${currency} and ${group.more} more ${currency}, says the game’s own page.`,
            sum && `And ${those} give${n > 1 ? '' : 's'} ${format(sum)}. That’s ${format(total)} before bonuses${animal ? `, enough for the ${animal.name}` : ''}.`,
            `We read that on ${longDay(group.read)}.`, earn].filter(Boolean).join(' '); // `earn`: what playing pays, seen in the game
    }
    const { read, days } = rewards;
    const week = days.reduce((a, b) => a + b, 0), total = start + sum + week;
    const best = ranked.find(({ price }) => price > 0 && price <= total);
    return `The tutorial gives ${format(start)} ${currency}${sum ? ` and ${those} ${format(sum)}` : ''}. The daily rewards pay ${list(days.map(format))} over ${worded(days.length)} days, ${format(week)} in all. `
        + `That’s ${format(total)}, enough for the ${best.name}, the strongest animal you can buy for it. We read that in the game on ${longDay(read)}.`;
}

// `close` is the game's sentence for a fight that could go the other way.
// How many days an animal takes, and some others, when somebody does it all: an hour of play, the daily quests, and the
// daily rewards in a row. After the last reward only play and quests count, because the game doesn’t say how they go on.
// `quick` is what three sets of quick quests pay at least.
function savingWords(ranked, { hour, quests, quick = 0, seen, rewards, to, also = [] }, currency) {
    const one = ranked.find(a => a.slug === to);
    const gifts = day => rewards.slice(0, day).reduce((a, b) => a + b, 0), has = day => day * (hour + quests + quick) + gifts(day);
    const days = a => { let day = 1; while (has(day) < a.price) day++; return day; }, n = days(one), row = Math.min(n, rewards.length);
    const others = ranked.filter(a => also.includes(a.slug)).sort((a, b) => a.price - b.price);
    return `${count(n, 'day')}, if you do it all. An hour of play a day pays ${format(hour)} ${currency}, the daily quests paid ${format(quests)} on ${longDay(seen)}, ${quick ? `three sets of quick quests pay ${format(quick)} or more, ` : ''}and the daily rewards add ${format(gifts(n))} over ${row} days in a row. That makes ${format(has(n))}, and the ${one.name} costs ${format(one.price)}. `
        + (others.length ? `${list(others.map((a, i) => i ? `the ${a.name} ${days(a)}` : `The ${a.name} takes ${count(days(a), 'day')}`))}. ` : '')
        + `With the hour of play alone, the ${one.name} takes ${count(Math.ceil(one.price / hour), 'day')}.${quick ? '' : ' Quick quests aren’t counted here, so it can go faster.'}`;
}

export function resultWords({ sides, winner, time }, game, close) {
    const [a, b] = sides;
    const timed = a.animal.bites != null;
    const seconds = count(time > 0 && time < 1 ? Number(time.toPrecision(2)) : Math.round(time), 'second');
    if (!winner) return {
        title: 'It’s a draw',
        detail: timed ? `Both reach zero health in ${seconds}. ${a.animal.name} lands ${count(a.needed, 'bite')} and ${b.animal.name} lands ${count(b.needed, 'bite')}.`
            : `Both reach zero health after ${count(a.needed, 'hit')}.`,
        share: `${a.animal.name} and ${b.animal.name} draw in ${game}. Can your animal beat them?`
    };
    const loser = winner === a ? b : a;
    const left = `with ${shown(winner.left)} health left`;
    const tight = close && kept(winner) < CLOSE;
    return {
        title: `${tight ? 'Close! ' : ''}${winner.animal.name} wins ${left}`,
        detail: (timed ? `It needs ${count(winner.needed, 'bite')}, ${seconds}. The ${loser.animal.name} would need ${count(loser.needed, 'bite')}.`
            : `It needs ${count(winner.needed, 'hit')}. The ${loser.animal.name} would need ${loser.needed}.`) + (tight ? ' ' + close : ''),
        share: `${winner.animal.name} beats ${loser.animal.name} in ${game} ${left}. Can your animal beat it?`
    };
}

// What one fewer brings: “the Elephant wins with 212 health left”.
function oneFewer(one, other, n) {
    const { winner } = packFight(one, other, n - 1);
    return winner ? `the ${one.name} wins with ${shown(winner.left)} health left` : 'it’s a draw';
}

// A link can also send too few or too many. Then the words say so.
export function packWords({ sides: [solo, pack], winner, standing }, n, game) {
    const one = solo.animal, other = pack.animal;
    const group = packName(other, n);
    const share = words => `${words} in ${game}. How many of yours does it take?`;
    if (!winner) return { title: 'It’s a draw', detail: `${group} and the ${one.name} fall at the same moment.`, share: share(`${group} and the ${one.name} draw`) };
    if (winner === solo) return { title: `${one.name} wins with ${shown(solo.left)} health left`, detail: `${group} aren’t enough.`, share: share(`The ${one.name} beats ${group}`) };
    const needed = packNeeded(one, other);
    const up = standing === 1 ? 'One is' : (standing < n ? standing : n === 2 ? 'Both' : `All ${n}`) + ' are';
    const more = needed < n ? ` ${needed === 1 ? 'One is' : needed + ' are'} enough.` : n > 2 ? ` With ${packName(other, n - 1)} ${oneFewer(one, other, n)}.` : '';
    return { title: group + ' win', detail: up + ' still standing.' + more, share: share(`${group} beat the ${one.name}`) };
}

const list = items => new Intl.ListFormat('en-GB').format(items);
const pct = value => `${clean(value * 100)}%`;
export const format = value => value?.toLocaleString('en-US') ?? 'N/A';
const price = (a, currency) => `${format(a.price)} ${currency}`;
const cost = (a, currency) => a.price === 0 ? 'Everybody starts with it.' : a.price != null ? `It costs ${price(a, currency)}.` : '';
const stats = a => `${format(a.health)} health, ${a.damage} damage and ${count(a.bites, 'bite')} a second`;
const lastBites = a => `${pct(a.last)} more damage on animals under ${pct(a.under)} health`;
const grown = a => `It’s grown up after ${count(a.grow, 'minute')}.`;
const priced = (a, currency) => a.price === 0 ? 'It’s free.' : cost(a, currency);
const food = { Carnivore: 'meat', Herbivore: 'plants', Omnivore: 'plants and meat' };

function classRule(rule) {
    if (rule.first) return `${pct(rule.first)} more damage with the first attack`;
    if (rule.armor) return `${pct(rule.armor)} extra health as armor, which takes hits first`;
    if (rule.last) return lastBites(rule);
    return rule.words;
}

export function cardTraits(a) {
    return [
        a.first && `As a ${a.class} it does ${pct(a.first)} more damage with its first attack.`,
        a.armor && `Its armor adds ${clean(fullHealth(a) - a.health)} health, which it loses first.`,
        a.last && `It does ${lastBites(a)}.`,
        a.rage && `Under ${pct(a.rage.under)} health it bites ${pct(a.rage.faster)} faster.`,
        a.ability && `Its ability is ${a.ability}${a.does ? ': it ' + a.does.replace(/\.$/, '') : ''}.`,
        a.effect && `Its bite causes ${a.effect}.`
    ];
}

export function animalWords(a, currency) {
    if (a.grow != null) return [
        `The ${a.name} has ${format(a.health)} health and does ${a.damage} damage with a hit.`,
        a.special != null && `Its special attack does ${a.special}.`,
        a.swim != null ? `It sprints at ${a.speed} and swims at ${a.swim}.` : a.speed != null && `Its speed is ${a.speed}.`,
        a.fly != null && `It flies at ${a.fly}.`,
        a.plates != null && (a.plates ? `Its ${a.plates} armor takes ${Math.round(100 - 100 * hurt(a))}% off every hit.` : 'It has no armor.'),
        a.stamina != null && `It has ${a.stamina} stamina.`,
        cardTraits(a)[4], a.reach && 'One bite of it hits up to three smaller animals at once.',
        grown(a), food[a.diet] && `It eats ${food[a.diet]}.`,
        a.extra, priced(a, currency)
    ].filter(Boolean).join(' ');
    const [first, armor, last, rage, ability, effect] = cardTraits(a);
    return [
        `The ${a.name} has ${stats(a)}. That’s ${a.dps} damage a second.`,
        first, armor, last, rage,
        a.class && !a.first && !a.armor && !a.last && `Its class is ${a.class}.`,
        a.speed != null && `Its speed is ${a.speed}.`,
        a.stamina != null && `It has ${a.stamina} stamina.`,
        ability, effect,
        a.lb && a.region && `It weighs ${format(a.lb)} pounds and lives in ${a.region === 'All regions' ? 'all regions' : 'the ' + a.region}.`,
        cost(a, currency)
    ].filter(Boolean).join(' ');
}

export function photoNote(ranked) {
    const photos = ranked.filter(a => a.photoOf).sort((a, b) => b.name.localeCompare(a.name, 'en'));
    const none = ranked.filter(a => a.photo === false && !a.img);
    return [photos.length && `For ${list(photos.map(a => 'the ' + a.name))} we show ${list(photos.map(a => a.photoOf))}.`,
        none.length && `We have no photo of ${list(none.map(a => 'a ' + a.name.toLowerCase()))} yet.`].filter(Boolean).join(' ');
}

// A newcomer’s card has its own reading date, until all of them are read again.
export function laterWords(ranked, all) { // `all`: the day the whole list was read
    return [...Map.groupBy(ranked.filter(a => a.read && a.read !== all), a => a.read)].sort().map(([day, some]) =>
        `${list(some.map((a, i) => `${i ? 'the' : 'The'} ${a.name}’s`))} are from ${longDay(day)}.`).join(' ');
}

// The small print for the animals that hit more than one at once.
export function reachRule(ranked) {
    const names = ranked.filter(a => a.reach).map(a => 'the ' + a.name);
    return names.length ? `Only ${list(names)} hit up to three smaller ones with one bite. The game doesn’t say what counts as smaller, so here it’s less health on the card.` : '';
}

function buyingSteps(buys, currency) {
    const [starter, first, ...rest] = buys;
    const steps = [first];
    for (const a of rest) if (a.wins >= steps.at(-1).wins + 5) steps.push(a);
    return `Start with the free ${starter.name} (${winCount(starter)}). Then get ${list(steps.map(a => `the ${a.name} for ${price(a, currency)} (${winCount(a)})`))}.`;
}

const matchups = [
    ['siberian-tiger', 'polar-bear', 'Tiger or polar bear: which one is stronger'],
    ['african-lion', 'siberian-tiger', 'Lion or tiger: who is better'],
    ['polar-bear', 'elephant-seal', 'Polar bear or elephant seal: who wins'],
    ['saltwater-crocodile', 'polar-bear', 'Crocodile or polar bear: who wins'],
    ['gray-wolf', 'cougar', 'Wolf or cougar: who wins']
];
const profiles = [['polar-bear', 'polar bear'], ['gray-wolf', 'wolf'], ['siberian-tiger', 'tiger'],
    ['african-lion', 'lion'], ['elephant-seal', 'elephant seal']];

export function gameQuestions(game, ranked, date, cards) {
    const { short, maker } = game;
    const { currency, letters, classes, older, young } = cards;
    const best = ranked[0];
    const growth = best.grow != null;
    const swims = ranked.some(a => a.swim != null);
    const buys = bestBuys(ranked);
    const others = ranked.length - 1;
    const most = (key, unit) => {
        const max = Math.max(...ranked.map(a => a[key] ?? -Infinity));
        if (!Number.isFinite(max)) return '';
        const names = ranked.filter(a => a[key] === max).map((a, i) => (i ? 'the ' : 'The ') + a.name);
        const value = key === 'speed' && !unit ? `speed ${max}` : `${format(max)} ${unit}`;
        return `${list(names)} ${names.length > 1 ? 'share first place' : 'leads'} at ${value}.`;
    };
    const questions = [];
    const add = (q, a) => { if (a) questions.push({ q, a }); };
    // The codes that worked come first, or into the game’s own question about codes.
    const codes = gameCodes(game)?.answer, aboutCodes = q => /\bcodes\b/i.test(q);
    if (codes && !game.asked?.some(([q]) => aboutCodes(q))) add(`What are the codes for ${short}?`, codes);
    const health = a => growth ? format(a.health) : a.health;
    // What decides a fight on a card: “980 health, 70 damage a hit and 10 armor”. Without the words only the numbers.
    const units = [' health', ` damage a ${growth ? 'hit' : 'bite'}`, ' armor'];
    const card = (a, words = ['', '', '']) => list([health(a), a.damage, a.plates].flatMap((n, i) => n == null ? [] : n + words[i]));
    const next = ranked.slice(1, 3).map((a, i) => `the ${a.name} with ${i ? a.wins : winCount(a)}`);
    const wins = best.wins === others ? `all ${others} others` : `${best.wins} of the other ${others}`;
    const basis = growth ? `hit equally often, with ${card(best, units)}` : `stand still and bite, with ${stats(best)}`;
    add(`What is the best animal in ${game.name}?`, `The ${best.name}. It beats ${wins} in a 1v1 where both ${basis}. Next come ${list(next)}.`);
    const top = ranked.slice(0, 5).map((a, i) => `${i + 1}. ${a.name}`);
    add(`What are the top ${top.length} animals in ${short}?`, `${top.join(', ')}, by how many of the other ${others} they beat in a 1v1.`);
    if (buys.length > 1 && buys[0].price === 0) add(`What should I get first in ${short}?`, buyingSteps(buys, currency));
    if (game.rewards || game.group) add(`How do you get ${currency} fast in ${short}?`, payWords(game, ranked, currency));
    for (const [question, answer] of game.asked || []) add(question, answer.hour ? savingWords(ranked, answer, currency) : codes && aboutCodes(question) ? codes + ' ' + answer : answer);
    const bySlug = new Map(ranked.map(a => [a.slug, a]));
    for (const [left, right, question] of game.matchups || matchups) {
        const a = bySlug.get(left), b = bySlug.get(right);
        if (!a || !b) continue;
        const result = fight(a, b);
        const winner = result.winner?.animal;
        const loser = winner === a ? b : a;
        const tight = winner && game.close && kept(result.winner) < CLOSE;
        // Less health and damage on the card, and still the winner: then it’s the speed of its bites.
        const quicker = winner && winner.bites > loser.bites && winner.health * winner.damage < loser.health * loser.damage;
        add(`${question} in ${short}?`, winner
            ? `The ${winner.name}, ${tight ? 'but it’s close: ' : 'with '}${format(shown(result.winner.left))} health left. It has ${card(winner, units)}. The ${loser.name} has ${card(loser)}.${quicker ? ` But the ${winner.name} bites more often: ${winner.bites} times a second against ${loser.bites}.` : ''}${tight ? ' ' + game.close : ''}`
            : growth ? `It’s a draw. ${resultWords(result, short).detail}` : 'It’s a draw. Both reach 0 health at the same time.');
    }
    for (const [many, single] of game.packs || []) {
        const one = bySlug.get(single), other = bySlug.get(many);
        const n = one && other && packNeeded(one, other);
        if (n > 1) add(`How many ${plural(other.name)} does it take to beat the ${one.name} in ${short}?`,
            `${n}. ${n === 2 ? 'Both' : 'All of them'} attack at once${reachOf(one, other) > 1 ? `, and one bite of the ${one.name} hits up to three of them` : ' and it takes them one by one'}. With ${n - 1} ${oneFewer(one, other, n)}.`);
    }
    for (const [slug, name] of game.profiles || profiles) {
        const a = bySlug.get(slug);
        if (!a) continue;
        const losses = ranked.filter(other => a.losesTo.some(l => l.slug === other.slug)).map(other => 'the ' + other.name);
        add(`Is the ${name} good in ${short}?`, `It’s number ${ranked.indexOf(a) + 1} of ${ranked.length}. It beats ${count(a.wins, 'animal')} and loses to ${losses.length > 8 ? losses.length : list(losses) || 'none'}. ${growth ? `${priced(a, currency)} ${grown(a)}`.trim() : cost(a, currency)}`.trim());
    }
    if (growth) {
        const times = ranked.slice().sort((a, b) => a.grow - b.grow);
        const slow = times.at(-1);
        const fast = list(times.filter(a => a.grow === times[0].grow).map(a => `the ${a.name}`)).replace('t', 'T');
        add(`Which animal grows up fastest in ${short}?`, `${fast}, in ${count(times[0].grow, 'minute')}. The ${slow.name} takes longest: ${count(slow.grow, 'minute')}.`);
    }
    add(`Which animal has the most health in ${short}?`, most('health', 'health'));
    add(`Which animal does the most damage in ${short}?`, growth
        ? [most('damage', 'damage with one hit'), most('special', 'damage with a special attack')].filter(Boolean).join(' ')
        : most('dps', 'damage a second') + ' ' + most('damage', 'damage in one bite'));
    add(`Which animal has the most armor in ${short}?`, most('plates', 'armor'));
    add(`What is the fastest animal in ${short}?`, swims
        ? [most('speed', 'in a sprint'), most('fly', 'in the air')].filter(Boolean).join(' ') : most('speed'));
    add(`Which animal is the best swimmer in ${short}?`, most('swim', 'in the water'));
    if (letters) {
        const [first, ...rest] = Object.keys(letters.health);
        const levels = scale => list(Object.entries(scale).map(([letter, value], i) => `${letter}${i ? '' : ' begins'} at ${value}`));
        add(`What does the C on a card in ${short} mean?`, `Each number on a card has a letter: ${first} is the best, then ${list([...rest, 'D'])}. For health ${levels(letters.health)}. For damage ${levels(letters.damage)}. For bites a second ${levels(letters.bites)}.`);
    }
    if (classes) add(`What do the classes do in ${short}?`, Object.entries(classes).map(([name, rule]) => `${name}: ${classRule(rule)}.`).join(' '));
    const total = game.except ? `The game has ${game.listed}: we left out ${game.except}.` : `That’s ${ranked.length} on its cards.`;
    add(`What animals are in ${short}?`, `${ranked.map(a => a.name).sort((a, b) => a.localeCompare(b, 'en')).join(', ')}. ${total}`);
    const source = `From each animal’s ${growth ? 'stats when you choose one, at 100% growth' : 'own card in the game (All animals, then Combat)'}, read on ${date}`;
    add('Where do the numbers come from?', `${[source + '.', laterWords(ranked, cards.read), older || 'An update can change them.'].filter(Boolean).join(' ')} The makers, ${maker}, have nothing to do with this page.`);
    if (game.omitted) add('What isn’t in the numbers?', game.omitted);
    if (young) add('What isn’t in the numbers?', `Abilities (F), bleeding, venom, injuries, healing, size and running away. ${young}`);
    questions.push({ q: 'And in real life?', a: `The ${game.animals[0].name} ranks first out of ${game.animals.length} by real strength.`, real: true });
    return questions;
}
