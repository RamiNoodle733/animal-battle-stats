// The animal page's "Size & speed" section: weight, size, speed and bite next to everyday things,
// and where each ranks among every animal on the site. (Its picture beside a person: lib/sizes.js.)
// Only measurements the Facts tab trusts are used: a researched animal's unverified values are left
// out, as they are there.
import { animals, fmtWeight, fmtLength, fmtSpeed, fmtBite } from './catalog.js';

const nf = (value, digits = 0) => Number(value).toLocaleString('en-US', { maximumFractionDigits: digits });
// "3.3", "12", "140"
const times = (ratio) => (ratio >= 10 ? nf(Math.round(ratio)) : nf(ratio, 1));

export function measured(animal, key) {
    const value = Number(animal[key]) || 0;
    if (!(value > 0)) return 0;
    const unverified = new Set(animal.profile?.unverifiedFacts || []);
    return animal.researched && unverified.has(key) ? 0 : value;
}

// The body's biggest dimension in cm, and whether it is a length or a height.
function size(animal) {
    const length = measured(animal, 'length_cm');
    const height = measured(animal, 'height_cm');
    if (!length && !height) return null;
    return length >= height ? { cm: length, key: 'length_cm', word: 'long' } : { cm: height, key: 'height_cm', word: 'tall' };
}

// Every animal's value for each measure, sorted, for "heavier than 92% of animals".
const SERIES = {
    weight: animals.map((animal) => measured(animal, 'weight_kg')).filter(Boolean).sort((a, b) => a - b),
    size: animals.map((animal) => size(animal)?.cm || 0).filter(Boolean).sort((a, b) => a - b),
    speed: animals.map((animal) => measured(animal, 'speed_mps')).filter(Boolean).sort((a, b) => a - b),
    bite: animals.map((animal) => measured(animal, 'bite_force_n')).filter(Boolean).sort((a, b) => a - b)
};

// The share (0-100) of animals with a known value that this one beats.
function beats(series, value) {
    let below = 0;
    for (const other of series) if (other < value) below += 1;
    return Math.round((below / Math.max(1, series.length - 1)) * 100);
}

function weightLine(kg) {
    if (kg >= 1500) return `As heavy as ${times(kg / 1500)} cars`;
    if (kg >= 105) return `As heavy as ${times(kg / 70)} people`;
    if (kg >= 45) return 'About as heavy as a person';
    if (kg >= 3) return kg / 4.5 < 1.3 ? 'About as heavy as a house cat' : `As heavy as ${times(kg / 4.5)} house cats`;
    if (kg >= 0.1) return kg / 0.2 < 1.3 ? 'About as heavy as a smartphone' : `As heavy as ${times(kg / 0.2)} smartphones`;
    if (kg >= 0.001) return `As heavy as ${times(kg * 1000)} paperclips`;
    const many = Math.round(1 / (kg * 1000));
    return many > 1 ? `${nf(many)} of them weigh as much as a paperclip` : 'About as heavy as a paperclip';
}

function sizeLine({ cm, word }) {
    const person = cm / 175;
    if (person >= 1.4) return `${times(person)}× a person's height`;
    if (person >= 0.85) return `About as ${word} as a person is tall`;
    if (cm >= 30) return `About ${times(cm / 30)} rulers ${word}`;
    if (cm >= 5) return `About ${times(cm / 8.56)} credit cards ${word}`;
    return cm < 2.4 ? 'Smaller than a coin' : `About ${times(cm / 2.4)} coins ${word}`;
}

function speedComparison(label, kmh) {
    const { metric, imperial } = fmtSpeed(kmh / 3.6, 1);
    return { line: `${label} (${metric})`, lineUS: `${label} (${imperial})` };
}

function speedLine(mps) {
    const kmh = mps * 3.6;
    if (kmh >= 67) return { line: `${times(kmh / 44.7)}× Usain Bolt's top speed` };
    if (kmh > 44.7) return speedComparison('Faster than Usain Bolt', 44.7);
    if (kmh >= 25) return { line: 'Faster than most people can sprint' };
    if (kmh >= 12) return { line: 'About as fast as a person running' };
    if (kmh >= 5) return { line: 'About jogging speed' };
    return speedComparison('Slower than a walk', 5);
}

// Against a man's maximal molar bite, 847 N (Waltimo & Könönen 1993; see scripts/human.js).
function biteLine(newtons) {
    const human = newtons / 847;
    if (human >= 1.5) return `${times(human)}× a human bite`;
    if (human >= 0.7) return 'About as strong as a human bite';
    return 'Weaker than a human bite';
}

// The four measures as tiles: value, everyday comparison, and rank among all animals.
export function vitals(animal) {
    const tiles = [];
    const kg = measured(animal, 'weight_kg');
    if (kg) tiles.push({ key: 'weight', label: 'Weight', value: fmtWeight(kg), line: weightLine(kg), beats: beats(SERIES.weight, kg), more: 'Heavier', most: 'heaviest', least: 'lightest' });
    const body = size(animal);
    if (body) tiles.push({ key: 'size', label: body.word === 'long' ? animal.labels?.length || 'Length' : 'Height', value: fmtLength(body.cm), line: sizeLine(animal.labels?.length ? { ...body, word: 'wide' } : body), beats: beats(SERIES.size, body.cm), more: 'Bigger', most: 'biggest', least: 'smallest' });
    const mps = measured(animal, 'speed_mps');
    if (mps) tiles.push({ key: 'speed', label: animal.labels?.speed || 'Top speed', value: fmtSpeed(mps), ...speedLine(mps), beats: beats(SERIES.speed, mps), more: 'Faster', most: 'fastest', least: 'slowest' });
    const newtons = measured(animal, 'bite_force_n');
    if (newtons) tiles.push({ key: 'bite', label: animal.labels?.bite || 'Bite force', value: fmtBite(newtons), line: animal.profile?.measures?.bite?.context || biteLine(newtons), beats: beats(SERIES.bite, newtons), more: 'Stronger bite', most: 'strongest bite', least: 'weakest bite' });
    // "Heavier than 92% of animals", or the record holder's own words at either end.
    for (const tile of tiles) {
        tile.rank = tile.beats >= 100 ? `The ${tile.most} animal on the site` : tile.beats <= 0 ? `The ${tile.least} animal on the site` : `${tile.more} than ${tile.beats}% of animals`;
    }
    return tiles;
}
