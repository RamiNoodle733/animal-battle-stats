// What our own counter counts (edge/tally.mjs): how often a game is started and finished, and a few other steps. The pages say the name of
// what happened and nothing else (scripts/analytics.js). A round that isn't the day's own one counts under a name of its own, with "_more".
// Our five Roblox games (lib/five.mjs): taps on each by the place they stand in, and how often the card under a finished round was seen.
export const ROBLOX = ['dig_out', 'launch_an_ai', 'filthy', 'big_swing', 'bubble_brawl'];
export const PLACES = ['page', 'home', 'games', 'round'];
const GAMES = ['puzzle', 'puzzle_more', 'rare', 'rare_more', 'mystery', 'mystery_more', 'zoom', 'beat', 'bracket', 'rare_chat', 'lion'];
export const COUNTED = new Set([
    ...GAMES.flatMap((game) => [`${game}_start`, `${game}_finish`]),
    ...[...PLACES, 'seen'].flatMap((place) => ROBLOX.map((game) => `roblox_${place}_${game}`)),
    'roblox_animals', // a tap on one of the two older games, wherever it is
    'roblox_top', 'roblox_menu', 'roblox_home', // on the way to /roblox-games: the button at the top of every page, the menu, the home page's tile
    'sign_up', 'share', 'league_start', 'league_join', 'rare_league_start', 'rare_league_join', 'rare_live', 'rare_chat_room', 'lion_open',
    'letters_try', 'letters_play' // "Animals that start with N": an answer in its box, and the way from there into Rare Spawn
]);

// The name something is counted under, or nothing. "Six orcas" and "Nine wolves" say puzzle_start as well (mode "team"): they are games of their own.
export function countedAs(name, { game, mode, entry_point: place } = {}) {
    if (mode === 'team') return '';
    const roblox = { roblox_play_click: game ? `roblox_${place}_${game}` : 'roblox_animals', roblox_card: `roblox_seen_${game}`, roblox_interest: `roblox_${place}` }[name];
    if (roblox) return COUNTED.has(roblox) ? roblox : '';
    const [, which, step] = /^(puzzle|rare|mystery)_(start|finish)$/.exec(name) || [];
    const today = which === 'puzzle' ? ['daily', 'friend', 'league'].includes(mode) : game === 'day';
    const own = which && !today ? `${which}_more_${step}` : name;
    return COUNTED.has(own) ? own : '';
}
