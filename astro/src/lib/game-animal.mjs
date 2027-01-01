import { fight, format, shown, tierFor } from './game-fight.mjs';
import { grade, guideRow } from './field-guide.mjs';

const list = items => new Intl.ListFormat('en-US').format(items);
const names = rows => list(rows.map(({ other }) => other.name));
const price = (a, currency) => a.price === 0 ? 'free' : format(a.price) + ' ' + currency;

// The duel reads the same fields from either the numbers table or the picture picker.
export function fighterData(animal, game, looksLeft) {
    const { slug, name, health, damage, bites, armor, plates, first, last, under, rage, reach, region, class: kind } = animal;
    return JSON.stringify({ slug, name, health, damage, bites, armor, plates, first, last, under, rage, reach,
        ...(game.look === 'field-guide' && { region, class: kind }), left: looksLeft(animal),
        guest: animal.photo === false || undefined }); // not one of ours: no page and no daily fight
}

export function matchups(animal, ranked) {
    return ranked.filter(other => other.slug !== animal.slug).map(other => {
        const { winner } = fight(animal, other);
        const result = !winner ? 'draw' : winner.animal === animal ? 'win' : 'loss';
        return { other, result, left: winner?.left ?? 0, health: shown(winner?.left ?? 0) };
    });
}

export function record({ wins, losses, draws }, total) {
    if (wins === total) return `Beats all ${total} other animals.`;
    if (losses === total) return `Loses to all ${total} other animals.`;
    const rest = draws ? `, loses to ${losses} and draws with ${draws}` : ` and loses to ${losses}`;
    return `Beats ${wins} of the other ${total}${rest}.`;
}

export function closest(rows) {
    return ['win', 'loss'].map(result => rows.filter(row => row.result === result)
        .sort((a, b) => a.left - b.left || a.other.name.localeCompare(b.other.name, 'en')).slice(0, 3));
}

export function valueFor(animal, rows, currency) {
    if (!currency || animal.price == null) return null;
    const cost = price(animal, currency);
    const sorted = rows.filter(row => row.other.price != null).sort((a, b) =>
        a.other.price - b.other.price || a.other.name.localeCompare(b.other.name, 'en'));
    const cheaper = sorted.filter(row => row.other.price < animal.price && row.result === 'loss');
    const higher = sorted.filter(row => row.other.price > animal.price);
    const wins = higher.filter(row => row.result === 'win');
    const lines = [];
    if (!animal.price) {
        const next = higher.slice(0, 3);
        for (const { other, result } of next) {
            const verb = { win: 'beats', loss: 'loses to', draw: 'draws with' }[result];
            lines.push(`The ${other.name} costs ${price(other, currency)}. The free ${animal.name} ${verb} it.`);
        }
    } else if (!cheaper.length) lines.push('No cheaper animal beats it.');
    else lines.push(`${cheaper.length} cheaper ${cheaper.length === 1 ? 'animal beats' : 'animals beat'} it${cheaper.length > 3 ? ', including ' : ': '}${names(cheaper.slice(0, 3))}.`);
    if (wins.length && !animal.price) lines.push(`It beats ${wins.length} more expensive animal${wins.length === 1 ? '' : 's'} in all.`);
    else if (wins.length) lines.push(`It beats ${wins.length} more expensive animal${wins.length === 1 ? '' : 's'}${wins.length > 3 ? ', including ' : ': '}${names(wins.slice(0, 3))}.`);
    else lines.push(higher.length ? 'It beats no more expensive animal.' : 'No animal costs more.');
    return { cost, title: animal.price ? `Is it worth ${cost}?` : `What can the free ${animal.name} beat?`, lines };
}

export function cardBars(animal, ranked, letters) {
    const labels = { health: 'Health', damage: 'Damage', bites: 'Bite spd', speed: 'Speed', stamina: 'Stamina', swim: 'Swimming', grow: 'Minutes' };
    return Object.entries(labels).filter(([key]) => animal[key] != null).map(([key, label]) => {
        const value = animal[key];
        const values = ranked.map(a => a[key]).filter(Number.isFinite);
        // Where the game gives no letter, use our existing tier scale, including half credit for ties.
        const letter = letters?.[key] ? grade(letters[key], value) : tierFor(
            values.filter(n => key === 'grow' ? n > value : n < value).length,
            values.filter(n => n === value).length - 1, values.length - 1);
        const text = key === 'bites' ? value.toFixed(1) + '/s' : format(value);
        return guideRow(label, value, Math.max(...values), letter, text, key === 'bites' ? 'Bites per second ' + value : label + ' ' + text);
    }).join('');
}

export function summary(game, a, total, cost, close) {
    const stats = [format(a.health) + ' health', a.damage + ' damage', cost].filter(Boolean).join(', ');
    const near = close.flat().sort((x, y) => x.left - y.left)[0];
    const rival = near ? ` ${near.result === 'win' ? 'Beats' : 'Loses to'} ${near.other.name} by ${near.health} health.` : '';
    const start = `${a.name} in ${game.name} on Roblox: ${stats}.`;
    const record = ` Beats ${a.wins} of ${total}.`;
    if ((start + record + rival).length <= 158) return start + record + rival;
    return `${a.name}, ${game.name} (Roblox): ${stats}. ${a.wins}/${total} wins.${rival}`;
}

export function questions(game, a, rows, cost) {
    const losses = rows.filter(row => row.result === 'loss');
    const answer = !losses.length ? 'No other animal beats it in our 1v1.' :
        `${losses.length} ${losses.length === 1 ? 'animal beats' : 'animals beat'} it${losses.length > 3 ? ', including ' : ': '}${names(losses.slice(0, 3))}.`;
    return [
        { q: `How much health and damage does the ${a.name} have in ${game.short}?`,
            a: `It has ${format(a.health)} health and does ${a.damage} damage a ${a.bites ? 'bite' : 'hit'}.` },
        { q: `What beats the ${a.name} in ${game.short}?`, a: answer },
        cost && { q: `How much does the ${a.name} cost in ${game.short}?`, a: a.price ? `It costs ${cost}.` : 'It’s free. Everybody starts with it.' }
    ].filter(Boolean);
}
