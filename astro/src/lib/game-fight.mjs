// Round off arithmetic noise before counting a whole bite or comparing two clocks.
const clean = value => Number(value.toPrecision(13));
export const fullHealth = animal => clean(animal.health * (1 + (animal.armor || 0)));

// One bite, as the cards say it: a predator's first one is harder, a scavenger's are harder on an animal that's nearly down.
const bite = (animal, other, left, nth) => clean(animal.damage * (nth ? 1 : 1 + (animal.first || 0)) * (left < other.health * (animal.under || 0) ? 1 + animal.last : 1));
// A game that doesn’t show how fast an animal attacks has no bites a second: then both hit equally often.
const wait = ({ bites = 1, rage, health }, left) => 1 / (bites * (rage && left < health * rage.under ? 1 + rage.faster : 1));

// How many bites it takes when the other one never bites back.
function bitesNeeded(animal, other) {
    let left = fullHealth(other), n = 0;
    while (left > 0) left = clean(left - bite(animal, other, left, n++));
    return n;
}

// Both stand still, bite at second 0 and then each at its own speed, until one is down. Bites at the same moment both land.
export function fight(a, b) {
    const sides = [a, b].map((animal) => ({ animal, left: fullHealth(animal), next: 0, hits: [] }));
    let time = 0;
    while (sides.every(({ left }) => left > 0)) {
        time = Math.min(...sides.map(({ next }) => next));
        const landing = sides.map((side, i) => side.next - time < 1e-6 ? bite(side.animal, sides[1 - i].animal, sides[1 - i].left, side.hits.length) : 0);
        sides.forEach((side, i) => { side.left = Math.max(0, clean(side.left - landing[1 - i])); });
        sides.forEach((side, i) => {
            if (!landing[i]) return;
            side.hits.push({ at: time, left: sides[1 - i].left });
            side.next = time + wait(side.animal, side.left);
        });
    }
    sides.forEach((side, i) => { side.needed = bitesNeeded(side.animal, sides[1 - i].animal); });
    return { sides, time, winner: sides.find(({ left }) => left > 0) || null };
}

// Each standing member has its own clock. Compute all damage before removing
// anyone so a last bite can still land on the same tick as a knockout.
export function packFight(one, other, count) {
    if (count === 1) return fight(one, other);
    const member = animal => ({ animal, left: fullHealth(animal), next: 0, bites: 0 });
    const solo = { ...member(one), hits: [] };
    const pack = { animal: other, left: clean(count * fullHealth(other)), hits: [] };
    const alive = Array.from({ length: count }, () => member(other));
    let time = 0;
    while (solo.left && alive.length) {
        time = Math.min(solo.next, ...alive.map(a => a.next));
        const target = alive[0];
        const strike = solo.next - time < 1e-6;
        const attackers = alive.filter(a => a.next - time < 1e-6);
        const damage = attackers.reduce((sum, a) => sum + bite(other, one, solo.left, a.bites++), 0);
        solo.left = Math.max(0, clean(solo.left - damage));
        if (strike) {
            target.left = Math.max(0, clean(target.left - bite(one, other, target.left, solo.bites++)));
            solo.next = time + wait(one, solo.left);
            if (!target.left) alive.shift();
            pack.left = clean(alive.reduce((sum, a) => sum + a.left, 0));
            solo.hits.push({ at: time, left: pack.left });
        }
        for (const a of attackers) {
            pack.hits.push({ at: time, left: solo.left });
            a.next = time + wait(other, a.left);
        }
    }
    const sides = [solo, pack];
    return { sides, time, winner: sides.find(side => side.left > 0) || null };
}

// Health on the screen: whole numbers, and never 0 while it stands.
export const shown = (left) => left > 0 ? Math.max(1, Math.round(left)) : 0;

export const thresholds = { S: 85, A: 70, B: 50, C: 30, D: 12, F: 0 };
export function tierFor(wins, draws, total) {
    return Object.keys(thresholds).find(tier => (wins + draws / 2) * 100 >= thresholds[tier] * total);
}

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
    }).sort((a, b) => b.wins - a.wins || clean(b.health * (b.dps ?? b.damage)) - clean(a.health * (a.dps ?? a.damage)));
}

export function gameRanking(roster, numbers) {
    if (!numbers) return null;
    const timed = roster.some(({ slug }) => 'bites' in (numbers.animals[slug] || {}));
    const required = timed ? ['health', 'damage', 'bites'] : ['health', 'damage', 'grow', 'speed', 'swim'];
    if (!roster.every(({ slug }) => required.every(key => {
        const value = numbers.animals[slug]?.[key];
        return Number.isFinite(value) && value > 0;
    }))) return null;
    return standing(roster.map(({ slug, name, img, biome }) => { const card = numbers.animals[slug]; return { name, ...numbers.classes?.[card.class], ...card, slug, img, biome }; }));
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

// For "Next fight": the close ones among the best 25. In a game where a few hits decide there are hardly any, then the 30 closest.
export function closePairs(ranked) {
    const top = ranked.slice(0, 25);
    const pairs = top.flatMap((a, i) => top.slice(i + 1).flatMap(b => {
        const { winner } = fight(a, b);
        return winner ? [{ pair: [a.slug, b.slug], margin: winner.left / fullHealth(winner.animal) }] : [];
    })).sort((a, b) => a.margin - b.margin);
    const close = pairs.filter(({ margin }) => margin < .15);
    return (close.length < 30 ? pairs.slice(0, 30) : close).map(({ pair }, i) => i % 2 ? pair.reverse() : pair);
}

export function otherPairs(pairs, a, b) {
    return pairs.filter(([x, y]) => !(x === a && y === b || x === b && y === a));
}

// Only show an upgrade when it beats every cheaper or quicker option by wins.
export function bestBuys(ranked) {
    const buys = [];
    const key = ranked[0]?.grow != null ? 'grow' : 'price';
    const choices = ranked.filter(a => Number.isFinite(a[key]) && (key === 'price' || a.wins > 0));
    for (const a of choices.sort((a, b) => a[key] - b[key] || b.wins - a.wins)) {
        if (!buys.length || a.wins > buys.at(-1).wins) buys.push(a);
    }
    return buys;
}

export function resultWords({ sides, winner, time }, game) {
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
    return {
        title: `${winner.animal.name} wins ${left}`,
        detail: timed ? `It needs ${count(winner.needed, 'bite')}, ${seconds}. The ${loser.animal.name} would need ${count(loser.needed, 'bite')}.`
            : `It needs ${count(winner.needed, 'hit')}. The ${loser.animal.name} would need ${loser.needed}.`,
        share: `${winner.animal.name} beats ${loser.animal.name} in ${game} ${left}. Can your animal beat it?`
    };
}

const list = items => new Intl.ListFormat('en-GB').format(items);
const pct = value => `${clean(value * 100)}%`;
export const format = value => value?.toLocaleString('en-US') ?? 'N/A';
const price = (a, currency) => `${format(a.price)} ${currency}`;
const cost = (a, currency) => a.price === 0 ? 'Everybody starts with it.' : a.price != null ? `It costs ${price(a, currency)}.` : '';
const stats = a => `${format(a.health)} health, ${a.damage} damage and ${count(a.bites, 'bite')} a second`;
const lastBites = a => `${pct(a.last)} more damage on animals under ${pct(a.under)} health`;
const grown = a => `It’s grown up after ${count(a.grow, 'minute')}.`;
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
        `It sprints at ${a.speed} and swims at ${a.swim}.`,
        a.fly != null && `It flies at ${a.fly}.`,
        grown(a), food[a.diet] && `It eats ${food[a.diet]}.`,
        a.extra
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
    return photos.length ? `For ${list(photos.map(a => 'the ' + a.name))} we show ${list(photos.map(a => a.photoOf))}.` : '';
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

export function gameQuestions(game, ranked, date, cards, buys = bestBuys(ranked)) {
    const { short, maker } = game;
    const { currency, letters, classes, older, young } = cards;
    const best = ranked[0];
    const growth = best.grow != null;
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
    const next = ranked.slice(1, 3).map((a, i) => `the ${a.name} with ${i ? a.wins : winCount(a)}`);
    const wins = best.wins === others ? `all ${others} others` : `${best.wins} of the other ${others}`;
    const basis = growth ? `hit equally often, with ${format(best.health)} health and ${best.damage} damage a hit` : `stand still and bite, with ${stats(best)}`;
    add(`What is the best animal in ${game.name}?`, `The ${best.name}. It beats ${wins} in a 1v1 where both ${basis}. Next come ${list(next)}.`);
    const top = ranked.slice(0, 5).map((a, i) => `${i + 1}. ${a.name}`);
    add(`What are the top ${top.length} animals in ${short}?`, `${top.join(', ')}, by how many of the other ${others} they beat in a 1v1.`);
    if (buys.length > 1 && buys[0].price === 0) add(`What should I get first in ${short}?`, buyingSteps(buys, currency));
    for (const [question, answer] of game.asked || []) add(question, answer);
    const bySlug = new Map(ranked.map(a => [a.slug, a]));
    const health = a => growth ? format(a.health) : a.health;
    for (const [left, right, question] of game.matchups || matchups) {
        const a = bySlug.get(left), b = bySlug.get(right);
        if (!a || !b) continue;
        const result = fight(a, b);
        const winner = result.winner?.animal;
        const loser = winner === a ? b : a;
        add(`${question} in ${short}?`, winner
            ? `The ${winner.name}, with ${shown(result.winner.left)} health left. It has ${health(winner)} health and ${winner.damage} damage a ${growth ? 'hit' : 'bite'}. The ${loser.name} has ${health(loser)} and ${loser.damage}.`
            : growth ? `It’s a draw. ${resultWords(result, short).detail}` : 'It’s a draw. Both reach 0 health at the same time.');
    }
    for (const [slug, name] of game.profiles || profiles) {
        const a = bySlug.get(slug);
        if (!a) continue;
        const losses = ranked.filter(other => a.losesTo.some(l => l.slug === other.slug)).map(other => 'the ' + other.name);
        add(`Is the ${name} good in ${short}?`, `It’s number ${ranked.indexOf(a) + 1} of ${ranked.length}. It beats ${count(a.wins, 'animal')} and loses to ${losses.length > 8 ? losses.length : list(losses) || 'none'}. ${growth ? grown(a) : cost(a, currency)}`.trim());
    }
    if (growth) {
        const times = ranked.slice().sort((a, b) => a.grow - b.grow);
        const fast = times[0], slow = times.at(-1);
        add(`Which animal grows up fastest in ${short}?`, `The ${fast.name}, in ${count(fast.grow, 'minute')}. The ${slow.name} takes longest: ${count(slow.grow, 'minute')}.`);
    }
    add(`Which animal has the most health in ${short}?`, most('health', 'health'));
    add(`Which animal does the most damage in ${short}?`, growth
        ? [most('damage', 'damage with one hit'), most('special', 'damage with a special attack')].filter(Boolean).join(' ')
        : most('dps', 'damage a second') + ' ' + most('damage', 'damage in one bite'));
    add(`What is the fastest animal in ${short}?`, growth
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
    const source = growth ? 'stats when you choose one, at 100% growth' : 'own card in the game (All animals, then Combat)';
    add('Where do the numbers come from?', `From each animal’s ${source}, read on ${date}. ${older || 'An update can change them.'} The makers, ${maker}, have nothing to do with this page.`);
    if (game.omitted) add('What isn’t in the numbers?', game.omitted);
    if (young) add('What isn’t in the numbers?', `Abilities (F), bleeding, venom, injuries, healing, size and running away. ${young}`);
    questions.push({ q: 'And in real life?', a: `The ${game.animals[0].name} ranks first out of ${ranked.length} by real strength.`, real: true });
    return questions;
}
