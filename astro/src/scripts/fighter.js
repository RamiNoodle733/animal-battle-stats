// The one place the browser turns a compact animal (/data/animals-lite.json, or
// the Human of scripts/human.js) into the profile the battle engine reads, and
// an engine result into "the math" a page can show. The Versus screen and the
// bracket game both use it, so they cannot disagree.
//
// Compact trait fields (lib/battle-traits.js compact()): gr = land x 10 + water
// (3 at home, 2 capable, 1 poor, 0 cannot fight there), tm = 1 for animals that
// fight as a team, cw = the share of the numbers credit a group of them gets when
// it is below 1 (people) and cm = the most points that costs, kd = kinds ("snake"),
// ed = specialist edges [[vs, points, why]].
export function toModel(animal) {
    const ground = Number.isFinite(animal.gr) ? animal.gr : 31;
    const traits = { land: Math.floor(ground / 10), water: ground % 10, team: Boolean(animal.tm) };
    if (animal.cw) traits.crowd = animal.cw;
    if (animal.cm) traits.crowdMost = animal.cm;
    if (animal.kd) traits.kinds = animal.kd;
    if (animal.ed) traits.edges = animal.ed.map(([vs, points, why]) => ({ vs, points, why }));
    return {
        name: animal.n,
        attack: animal.atk,
        defense: animal.def,
        agility: animal.agi,
        stamina: animal.sta,
        intelligence: animal.int,
        special: animal.spl,
        weight_kg: animal.w,
        traits
    };
}

const ORDER = ['attack', 'defense', 'agility', 'stamina', 'intelligence', 'special'];
const ARENA_NAMES = { land: 'On land', water: 'In deep water' };
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const score = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const points = (value) => (Math.abs(value) >= 9.95 ? String(Math.round(Math.abs(value))) : Math.abs(value).toFixed(1));

// What each part of the model was worth, and to which side: the six ratings,
// body weight, any specialist edge, the arena and the numbers. `result` is what
// the engine's compare / compareGroups returned; the names are how each side is
// called in the list ("Gray Wolf", "3 Gray Wolves").
export function mathLines(result, left, right) {
    const lines = [];
    const add = (label, value) => { if (Math.abs(value) >= 0.05) lines.push({ label, points: value }); };
    for (const factor of [...result.factors].sort((x, y) => ORDER.indexOf(x.key) - ORDER.indexOf(y.key))) {
        add(`${factor.label}: ${score(factor.left)} against ${score(factor.right)}`, factor.contribution);
    }
    add('Body weight', result.size || 0);
    const items = result.adjustments || [];
    // The same penalty on both sides cancels (two land animals in deep water): no lines for it.
    const cancelled = (item) => item.key !== 'specialist' && items.some((other) => other.key === item.key && other.side !== item.side && other.points === item.points);
    for (const item of items) {
        if (cancelled(item)) continue;
        const signed = item.side === 'left' ? item.points : -item.points;
        const name = item.side === 'left' ? left.one : right.one;
        if (item.key === 'specialist') add(`Specialist: ${item.why}`, signed);
        else if (item.key === 'arena') add(`${ARENA_NAMES[result.arenaKey] || 'Arena'}: the ${name} ${item.why}`, signed);
        else if (item.key === 'teamwork') add(`Teamwork: the ${name} ${item.why}`, signed);
    }
    add(`Numbers: ${left.count.toLocaleString('en-US')} against ${right.count.toLocaleString('en-US')}`, result.numbers || 0);
    return lines.map((line) => ({ ...line, favors: line.points > 0 ? left.all : right.all }));
}

// The same as a short piece of HTML. `left` and `right` are { one, all, count }:
// the animal's name, the side's name with its count, and the count.
export function mathHtml(result, left, right) {
    if (!result || result.probability === null || result.probability === undefined) return '';
    const rows = mathLines(result, left, right)
        .map((line) => `<li><span>${esc(line.label)}</span><b>${esc(line.favors)} +${points(line.points)}</b></li>`)
        .join('');
    const ahead = result.margin >= 0 ? left.all : right.all;
    const chance = Math.round(Math.max(result.probability, 1 - result.probability) * 100);
    const total = Math.abs(result.margin) < 0.05
        ? 'Total: level, which is 50%'
        : `Total: ${esc(ahead)} ahead by ${points(result.margin)} points, which is ${chance}%`;
    return `<h3>How the model scored it</h3><ul>${rows}</ul><p class="math-total">${total}</p><p class="small muted">Points add up, then turn into a win chance: 6 points ahead is 73%, 12 is 88%, 18 is 95%. No result is shown above 99%.</p>`;
}
