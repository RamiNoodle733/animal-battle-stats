// What our own counter counts (edge/tally.mjs): how often a game is started and finished, and a few other steps. The pages say the name of
// what happened and nothing else (scripts/analytics.js). A round that isn't the day's own one counts under a name of its own, with "_more".
const GAMES = ['puzzle', 'puzzle_more', 'rare', 'rare_more', 'mystery', 'mystery_more', 'zoom', 'beat', 'bracket', 'rare_chat', 'lion'];
export const COUNTED = new Set([
    ...GAMES.flatMap((game) => [`${game}_start`, `${game}_finish`]),
    'sign_up', 'share', 'league_start', 'league_join', 'rare_league_start', 'rare_league_join', 'rare_live', 'rare_chat_room', 'lion_open'
]);

// The name something is counted under, or nothing. "Six orcas" and "Nine wolves" say puzzle_start as well (mode "team"): they are games of their own.
export function countedAs(name, { game, mode } = {}) {
    if (mode === 'team') return '';
    const [, which, step] = /^(puzzle|rare|mystery)_(start|finish)$/.exec(name) || [];
    const today = which === 'puzzle' ? ['daily', 'friend', 'league'].includes(mode) : game === 'day';
    const own = which && !today ? `${which}_more_${step}` : name;
    return COUNTED.has(own) ? own : '';
}
