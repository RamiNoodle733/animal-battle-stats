// The codes of another maker's game, each typed in by us (`codes` in data/roblox-animal-games.json). Only what worked is told, and on which day.
export const longDay = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });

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
