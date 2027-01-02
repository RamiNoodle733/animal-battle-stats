// Build time: what a "Who barely beats an African Lion?" card says about an animal (components/WhoBarely.astro).
// The rules are in lib/barely.mjs.
import engine from '../../../js/battle-engine.js';
import pools from '../../../data/extreme-diff-fighters.json';
import names from '../../../data/known-animals.json';
import { GET as roster } from '../pages/data/animals-lite.json.js';
import { getAnimal } from './catalog.js';
import { arenaOf, askAbout, bandFor, three } from './barely.mjs';
import { canFight, dayNumber, dayStart, fight, NEVER_OURS, secretOn } from './extreme-diff.mjs';
import { HELD } from './held.mjs';
import { toModel } from '../scripts/fighter.js';

const model = engine || globalThis.ABSBattleEngine;
const known = new Set(names);
const lite = await roster().json();
const models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(lite.filter((animal) => canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));

// Same roster and arenas as the seven fights. Stop at the first possible win.
let possible;
export function holdable() {
    return possible ||= new Set(HELD ? lite.map(a => a.s).filter(slug => !NEVER_OURS.includes(slug) &&
        Object.entries(models).some(([arena, roster]) => roster.has(slug) && pools[arena].some(foe =>
            foe !== slug && roster.has(foe) && fight(model, roster.get(slug), roster.get(foe), arena).grade === 'extreme'))) : []);
}

// Animals everybody knows, in the order the Held tab offers the ones nobody holds (pages/community.astro). No fight of the
// orca or the elephant is close enough today, so those only wait here.
const FAMOUS = ['bengal-tiger', 'african-lion', 'gorilla', 'polar-bear', 'saltwater-crocodile', 'great-white-shark', 'gray-wolf',
    'hippopotamus', 'orca', 'african-elephant', 'king-cobra', 'komodo-dragon', 'bald-eagle', 'grizzly-bear', 'cheetah', 'ostrich',
    'giraffe', 'leopard', 'jaguar', 'honey-badger', 'moose', 'cougar', 'green-anaconda', 'snow-leopard', 'red-fox'];
export const famous = () => FAMOUS.filter((slug) => holdable().has(slug)).map((slug) => lite.find((animal) => animal.s === slug));

// The answers of a day nobody has played yet stay secret: on the day an animal is an opponent, and on the day before,
// its card shows the day's game instead. The site is built often, so the next hundred days travel with the pages.
export const AHEAD = 100;
export const built = dayNumber(Date.now());
export const midnight = dayStart(built);
const secrets = Array.from({ length: AHEAD + 2 }, (none, index) => secretOn(built + index - 1, pools));

// The same animals for the home page (scripts/home-take.js). "honey-badger.13.14": on days 13 and 14 every opponent it beats
// with 15 HP or less is a secret, so nobody can win it then.
export const offers = () => famous().map(({ s: slug }) => {
    const close = Object.entries(models).flatMap(([arena, roster]) => (roster.has(slug) ? pools[arena] : []).filter(foe =>
        foe !== slug && roster.has(foe) && fight(model, roster.get(slug), roster.get(foe), arena).grade === 'extreme'));
    return [slug, ...secrets.flatMap((secret, index) => (close.every(foe => secret.has(foe)) ? [built + index - 1] : []))].join('.');
}).join(' ');

export const hiddenDays = (slug) => secrets.flatMap((secret, index) => (secret.has(slug) ? [index - 1] : []));

export function matchupBand(a, b) {
    const band = bandFor([a, b].map(({ slug, name }) => ({ s: slug, n: name })), pools);
    if (!band.slug) return band;
    const card = barely(band.slug);
    return { ...band, ask: card?.ask || band.ask, hide: card?.hide || hiddenDays(band.slug) };
}

const cards = new Map();
// { ask, picks: [animal, animal, animal], hide: [days from the build on] }, or null when nobody barely beats it. See askFrom() for a whole list.
export function barely(slug) {
    if (!cards.has(slug)) {
        const arena = arenaOf(model, models, slug, pools);
        const picks = arena && three(model, models, slug, arena, known);
        cards.set(slug, picks ? { ask: askAbout(getAnimal(slug).name, arena), arena, picks: picks.map(getAnimal), hide: hiddenDays(slug) } : null);
    }
    return cards.get(slug);
}

// A list asks about one of its own animals: the first of these that stays no secret for the next ten days, or else the one whose
// secret day is farthest away. The site is built more often than that, and a card hides itself on such a day anyway.
export function askFrom(slugs) {
    const free = slugs.map((slug) => [slug, barely(slug)]).filter(([, card]) => card).map(([slug, { hide }]) => [slug, hide[0] ?? AHEAD]);
    return (free.find(([, days]) => days > 10) || free.sort((a, b) => b[1] - a[1])[0])?.[0];
}
