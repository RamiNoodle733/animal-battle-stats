// The codes of another maker's game, each typed in by us (`codes` in data/roblox-animal-games.json). Only what worked is told, and on which day.
export const longDay = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const worded = n => WORDS[n] || n;

// What the codes that give the game’s money add up to. `all`: how to call them, if something else is among them they’re just “Together”.
export function codesWorth({ codes }, currency) {
    const sums = (codes?.works || []).map(({ gives = '' }) => gives.endsWith(' ' + currency) ? Number(gives.replace(/\D/g, '')) : 0), n = sums.length;
    return { n, sum: sums.reduce((a, b) => a + b, 0), all: !sums.every(Boolean) ? 'Together' : n === 1 ? 'This one' : n === 2 ? 'Both' : 'All ' + worded(n) };
}

export function gameCodes({ codes }) {
    if (!codes?.works?.length) return null;
    const { works, where, gone } = codes;
    const day = longDay(codes.tried), one = works.length === 1;
    return {
        works, where,
        tried: `We typed ${one ? 'it' : 'them'} in on ${day.replaceAll(' ', '\u00a0')}. ${one ? 'It' : 'These'} worked.`, // the day stays on one line
        answer: `On ${day} ${one ? 'this one' : 'these'} worked: ${works.map(({ code, gives }) => gives ? `${code} (${gives})` : code).join(', ')}. ${where}`,
        gone: gone?.length ? 'Stopped working: ' + gone.join(', ') : ''
    };
}
