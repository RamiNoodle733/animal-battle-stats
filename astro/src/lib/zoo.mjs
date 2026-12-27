import { lookUp, plain, singles, spelledLike } from './animal-names.mjs';
import { searchAnimals } from './animal-search.mjs';

// Compare calendar labels. Midnight-to-midnight elapsed time can be 23 or 25 hours.
export function zooDay(date) {
    return (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2026, 11, 28)) / 86400000;
}
export function animalOn(order, day) {
    return order[((day % order.length) + order.length) % order.length];
}

// "a Pallas's cat", "an emu", "a Eurasian eagle-owl"
const PROPER = /\b(?:african|american|arctic|asian|bactrian|eurasian|gal[aá]pagos|gila|indian|japanese|komodo|pallas|siberian|steller|tasmanian)/g;
export function called(name) {
    const title = name.toLowerCase().replace(PROPER, (word) => word[0].toUpperCase() + word.slice(1)).replace('Galapagos', 'Galápagos');
    return (/^(?!eu)[aeiou]/i.test(title) ? 'an ' : 'a ') + title;
}

export function zooSearch(roster, names) {
    const aliases = Object.entries(names).map(([slug, name]) => [plain(name), roster.find((animal) => animal.s === slug)]);
    return (query) => {
        const result = lookUp(roster, query, searchAnimals);
        const typed = plain(query);
        const exact = aliases.find(([name]) => singles(typed).includes(name) || singles(name).includes(typed));
        if (exact) result.sure = exact[1];
        const more = aliases.filter(([name]) => typed.length >= 4 && name.startsWith(typed)).map(([, animal]) => animal);
        const found = [...new Set([result.sure, ...result.found, ...more].filter(Boolean))];
        return { ...result, found: found.length ? found : spelledLike(roster, query) };
    };
}

export function shareText(name, won, look) {
    return `${name}'s close-up of the day: ${won ? `I got it on look ${look}.` : "I couldn't guess it."} Can you?`;
}
