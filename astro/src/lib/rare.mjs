// A try-out (/try/rare-spawn, linked from nowhere): name an animal that fits the question, and the fewer people look it up, the more points.
// The answers and their points are in data/rare/<question>.json: [name, look-ups last month, points, photo or 0, other names, may be typed].
export const SECONDS = 25;
export const SIZE = 7;
export const KINDS = [
    { id: 'common', from: 0, name: 'Common' },
    { id: 'uncommon', from: 30, name: 'Uncommon' },
    { id: 'rare', from: 50, name: 'Rare' },
    { id: 'epic', from: 70, name: 'Epic' },
    { id: 'legendary', from: 90, name: 'Legendary' }
];
export const kindOf = (points) => KINDS.filter((kind) => points >= kind.from).pop();
// what stands big on the screen, and what it says to a real animal that doesn't fit
export const ASKS = {
    cat: ['A cat, wild or tame', 'That’s no cat.'],
    job: ['A job in its name', 'There’s no job in that name.'],
    shark: ['A shark', 'That’s no shark.'],
    food: ['A food in its name', 'There’s no food in that name.'],
    k: ['Starts with K', 'That doesn’t start with K.'],
    beast: ['Another animal in its name', 'There’s no other animal in that name.'],
    dog: ['A dog breed', 'That’s no dog breed.'],
    bear: ['A bear', 'That’s no bear.'],
    colour: ['A color in its name', 'There’s no color in that name.'],
    whale: ['A whale or a dolphin', 'That’s no whale and no dolphin.'],
    body: ['A body part in its name', 'There’s no body part in that name.'],
    snake: ['A snake', 'That’s no snake.'],
    fish: ['Ends in “fish”', 'That doesn’t end in “fish”.'],
    bird: ['Ends in “bird”', 'That doesn’t end in “bird”.']
};
export const SETS = [['cat', 'job', 'shark', 'food', 'k', 'beast', 'dog'], ['bear', 'colour', 'whale', 'body', 'snake', 'fish', 'bird']];
const LINES = {
    common: ['bro really said {name}.', 'ok, that one was free.', '{name}. bold.'],
    uncommon: ['ok, not bad.', 'fine, that counts.', 'getting warmer.'],
    rare: ['wait, who knows that.', 'ok, that was a good one.', 'somebody paid attention.'],
    epic: ['zookeeper behavior.', 'who just knows that.', 'ok, calm down.'],
    legendary: ['how do you even know that.', 'nobody was ready for that.', 'ok, you win the zoo.']
};
export const lineFor = (kind, name, turn) => LINES[kind][turn % LINES[kind].length].replace('{name}', name.toLowerCase());
export const verdict = (total) => ['you looked at the zoo map once.', 'you’ve been to one zoo.', 'you watch animal videos at 3am.', 'ok, who let the zookeeper in.', 'you’re banned from every animal quiz.'][Math.min(4, Math.floor(total / 140))];

export const flat = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\bgray\b/g, 'grey').replace(/\bcolou?red\b/g, 'coloured').trim();
const single = (text) => (/(ss|us|is|as|os)$/.test(text) ? text : text.replace(/ies$/, 'y').replace(/(sh|ch|x)es$/, '$1').replace(/wolves$/, 'wolf').replace(/([^s])s$/, '$1'));
export const keyOf = (text) => single(flat(text)).replace(/ /g, '');

// how many slips there are between two words: a wrong, missing, extra or swapped letter
function slips(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        let best = Infinity;
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            best = Math.min(best, d[i][j]);
        }
        if (best > most) return most + 1;
    }
    return d[a.length][b.length];
}
// a question's answers by every name they go by
export function bookOf(file) {
    const names = new Map();
    file.rows.forEach((row, index) => { if (row[5]) names.set(keyOf(row[0]), index); });
    file.rows.forEach((row, index) => { for (const key of row[4].split(' ')) if (key && !names.has(key)) names.set(key, index); });
    return { ...file, names };
}
export function findIn(book, text, exact = false) {
    const key = keyOf(text);
    if (book.names.has(key)) return book.names.get(key);
    if (exact || key.length < 5) return -1;
    const most = key.length >= 8 ? 2 : 1; let best = null;
    for (const [name, index] of book.names) {
        if (name[0] !== key[0]) continue;
        const far = slips(key, name, most);
        if (far <= most && (!best || far < best.far || (far === best.far && book.rows[index][1] > book.rows[best.index][1]))) best = { far, index };
    }
    return best ? best.index : -1;
}
