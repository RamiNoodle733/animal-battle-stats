import { calendarDay, dayNumber } from '../../../lib/game-day.mjs';
// What our own counter counts (edge/tally.mjs): how often a game is started and finished, and a few other steps. The pages say the name of
// what happened and nothing else (scripts/analytics.js). A round that isn't the day's own one counts under a name of its own, with "_more".
// Our Roblox games (lib/five.mjs): taps on each by the place they stand in, and how often the card under a finished round was seen.
import { ROBLOX_IDS as ROBLOX } from './five.mjs?ids';
export { ROBLOX };
export const PLACES = ['page', 'home', 'games', 'round', 'tiers'];
// Rare Spawn and the animals by letter in other languages (lib/rare-abroad.mjs), each under a name of its own: rare_start_de
import { ABROAD } from './rare-editions.mjs';
export { ABROAD };
// Their own counter (scripts/zoo-counter.js) knows its names itself.
const ZOOS = ['potter_park', 'sedgwick_county', 'milwaukee_county', 'brevard', 'hogle', 'akron', 'franklin_park', 'blank_park', 'fort_wayne', 'tulsa'];
const GAMES = ['puzzle', 'puzzle_more', 'rare', 'rare_more', 'common', 'mystery', 'mystery_more', 'zoom', 'size', 'beat', 'bracket', 'rare_chat', 'common_chat', 'lion'];
export const ONCE = new Set([
    ...(!import.meta.env ? ['held_seen', 'held_free_seen', 'held_tap', 'held_took', 'held_guest', 'held_bell', 'held_list'] : []),
    ...(!import.meta.env ? ['take_open', 'take_start', 'take_found', 'take_missed', 'take_again', 'take_back', 'take_dare', 'take_dare_open', 'home_take_seen', 'home_take_tap'] : []),
    ...(!import.meta.env ? ['bears_seen', 'animal_kept', 'bear_first', 'bear_second', 'bear_all', 'near_miss_seen', 'chase_seen', 'chase_start', 'chase_won'] : []),
    'call_streak_3', 'call_streak_5', 'call_streak_10',
    'vs_band', 'signup_seen', 'signup_begun', 'signup_google', 'signup_roblox',
    'offer_seen', 'offer_google', 'offer_roblox', 'offer_name', 'offer_login',
    'rare_untimed', 'rare_animals_open', 'rare_animals_try', 'guess_open', 'week_seen', 'table_seen', 'record_seen', 'today_waiting', 'friend_open', 'friend_finish', 'week_play_seen', 'card_pick',
    'home_seen', 'home_open', 'remind_seen', 'remind_new_seen', 'many_fight', 'many_enough',
    ...(!import.meta.env || import.meta.env.PUBLIC_ABS_VIP === 'on' ? ['trial_seen'] : []),
    ...(!import.meta.env ? ['week_home_seen'] : []) // from a home page opened before home_take_seen took its place
]);
export const COUNTED = new Set([
    ...(!import.meta.env ? ['feral', 'savannah', 'pixel'].flatMap(code => ['seen', 'fight', 'out'].map(step => `embed_${step}_${code}`)) : []),
    // Only the pages with these controls register their steps in the browser.
    ...(!import.meta.env ? ['clicks_play', 'xd_send', 'xd_panic', 'home_type', 'home_fight', 'men_seen', 'men_pick', 'own_open', 'own_made', 'own_play', 'own_finish', 'own_make_again', 'own_today'] : []),
    // So do the small games. Where a visit begins stands on the page itself (data-arrival).
    ...(!import.meta.env ? [
        'came_ja_rare', 'came_ar_rare', 'came_ja_size', 'came_ja_zoom', 'came_ja_men', 'came_ja_mid', 'ja_mid_start', 'ja_mid_more', 'came_ja_ton', 'ja_shelf', 'ja_offer', 'ja_offer_take',
        ...['ja', 'ar'].flatMap(lang => [lang + '_missing', ...Array.from({ length: 14 }, (_, i) => lang + '_km' + i)]),
        'size_start_ja', 'size_finish_ja', 'zoom_start_ja', 'zoom_finish_ja', 'ja_men_start', 'ja_men_finish', 'ja_ton_start', 'ja_ton_finish',
        // (beatEvents() of lib/beat-editions.mjs, written out: this file travels with every page, and what it imports would too)
        ...['ja', 'ar', 'ko'].flatMap(lang => ['came_' + lang + '_beat', lang + '_beat_start', lang + '_beat_finish', ...Array.from({ length: 11 }, (_, i) => lang + '_beat_p' + i * 10)])
    ] : []),
    ...ONCE, 'guest_limit', 'limit_typed', 'limit_join', 'card_join',
    ...(!import.meta.env || import.meta.env.PUBLIC_ABS_VIP === 'on' ? [
        'account_limit', 'trial_tap', 'vip_open', 'vip_parent', 'vip_gift',
        'review_seen', 'review_open', 'review_free', 'review_full', 'review_swap', 'review_offer_seen', 'review_offer', 'career_open', 'career_offer',
        'review_demo', 'review_demo_swap', 'review_vip_seen',
        'extra_slot_1', 'extra_slot_2', 'extra_slot_3', 'extra_slot_4', 'extra_slot_5',
        'dare_seen', 'dare_send', 'dare_finish', 'dare_rounds',
        ...['month', 'forever', 'friends'].flatMap((plan) => [
            'vip_tap_' + plan, 'vip_join_' + plan, 'vip_reauth_' + plan,
            'vip_failed_' + plan, 'vip_handoff_' + plan, 'vip_paid_' + plan
        ])
    ] : []),
    ...(!import.meta.env ? ['week_home_tap', 'home_row_feral', 'home_row_savannah', 'home_row_pixel'] : []),
    'warmup_play', 'signup_quick',
    ...(!import.meta.env ? ['ton_start', 'ton_finish', 'ton_more', 'ton_extra_start', 'ton_extra_finish', 'ton_friend_start', 'ton_join'] : []),
    ...(!import.meta.env ? ZOOS.flatMap((slug) => ['open', 'guess', 'done', 'send', 'on'].map((step) => `zoo_${step}_${slug}`)) : []),
    'week_more', 'week_take', 'week_join', 'week_play', 'record_keep', 'today_thing',
    'table_take', 'table_join', 'table_play',
    'rare_animals_play',
    'next_seen', 'next_locked', 'next_remind', 'next_open', 'next_right', 'next_wrong', 'daily_back',
    'guess_locked', 'guess_play',
    'home_tap', 'home_add', 'home_no',
    'remind_tap', 'remind_on', 'remind_no', 'remind_add', 'remind_off',
    'remind_new_tap', 'remind_new_on', 'remind_new_no', 'remind_new_add',
    ...GAMES.flatMap((game) => [`${game}_start`, `${game}_finish`]),
    ...[...PLACES, 'seen'].flatMap((place) => ROBLOX.map((game) => `roblox_${place}_${game}`)),
    'roblox_animals', // a tap on one of the two older games, wherever it is
    'roblox_top', 'roblox_menu', 'roblox_home', // on the way to /roblox-games: the button at the top of every page, the menu, the home page's tile
    'quick_made', 'quick_password', 'quick_back', 'quick_kept',
    'sign_up', 'share', 'league_start', 'league_join', 'rare_league_start', 'rare_league_join', 'rare_live', 'rare_chat_room', 'common_chat_room', 'lion_open',
    'letters_try', 'letters_play', // "Animals that start with N": an answer in its box, and the way from there into Rare Spawn
    ...ABROAD.flatMap((code) => ['rare_start', 'rare_finish', ...(code === 'ar' ? [] : ['letters_try', 'letters_play'])].map((name) => `${name}_${code}`))
]);

// The browser registers these only on Rare Spawn. Keep them out of both dev and production startup bundles.
if (!import.meta.env?.PROD && !import.meta.env?.DEV) {
    COUNTED.add('ja_key').add('ja_back').add('ja_talk_seen').add('ja_talk_tap').add('ja_talk_post').add('ja_talk_line').add('ja_talk_line_post');
    COUNTED.add('ja_ans_seen').add('ja_ans_free').add('ja_ans_lock').add('ja_vip_tap').add('ja_vip_open');
}

// Links people send each other, under the page's own name at both ends: sent_rare-spawn where one goes out, got_rare-spawn where a visit
// begins with one, got_rare-spawn_play when that visit starts a game.
export const LINKED = ['extreme-diff', 'league', 'round', 'rare-spawn', 'mystery-fighter', 'guess-the-animal', 'wrong-size', 'common-spawn', 'one-ton',
    'dont-wake-the-lion', 'animal-bracket', 'animals-i-could-beat-in-a-fight', 'tier-list', 'compare', 'vote'];
export function linked(path, kind = '') {
    const page = path.replace(/^\/[a-z]{2}(?=\/)/, '').split('/')[1];
    const name = /league/.test(kind) || /rare-spawn\/\w{7}$/.test(path) ? 'league' : kind === 'extreme_diff' || /^(score|beat)$/.test(page) ? 'extreme-diff' : page === 'make-a-round' ? 'round' : page;
    return LINKED.includes(name) ? name : '';
}
// A score to beat, a list, a party or a challenge, and nothing that only leads to a place on a page or to a fight (#3-african-lion/african-elephant)
export const FRIENDS = /^\/(score|beat|league|round)\/.|rare-spawn\/\w{7}($|[?#])|#(beat|hidden|mine)-|unlimited#run-|#\d{1,3}-[\da-f](?!.*\/)|#\d{5}$|[?&](beat|ch|challenge)=/;

// The name something is counted under, or nothing. "Six orcas" and "Nine wolves" say puzzle_start as well (mode "team"): they are games of their own.
export function countedAs(name, { game, mode, entry_point: place, tongue } = {}) {
    // The Worker checks the code against the current games.
    if (/^came_[a-z\d]+(?:_play|_rate|_animal)?$/.test(name)) return name;
    // Only pages with complete cards register these names in the browser.
    if (!import.meta.env && /^(?:came_[a-z]+_fight|fight_[a-z]+(?:_send|_pack|_discord)?|day_[a-z]+_(start|finish|send|join)|codes_[a-z]+_copy)$/.test(name)) return name;
    const [, out, back] = /^(?:sent_([a-z-]+)|got_([a-z-]+)(?:_play)?)$/.exec(name) || [];
    if (out || back) return LINKED.includes(out || back) ? name : '';
    if (mode === 'team') return '';
    if (tongue && COUNTED.has(`${name}_${tongue}`)) return `${name}_${tongue}`;
    const roblox = { roblox_play_click: game ? `roblox_${place}_${game}` : 'roblox_animals', roblox_card: `roblox_seen_${game}`, roblox_interest: `roblox_${place}` }[name];
    if (roblox) return COUNTED.has(roblox) ? roblox : '';
    const [, which, step] = /^(puzzle|rare|mystery)_(start|finish)$/.exec(name) || [];
    const today = which === 'puzzle' ? ['daily', 'friend', 'league'].includes(mode) : game === 'day';
    const own = which && !today ? `${which}_more_${step}` : name.replace(/^reminder_/, 'remind_');
    if (place === 'new_score' && /^remind_(seen|tap|on|no|add)$/.test(own)) return own.replace('remind_', 'remind_new_');
    return COUNTED.has(own) ? own : '';
}

// Only the browser where the account started knows which later events belong to it.
export function quickStep(user, step, count, now = Date.now()) {
    if (!user?.id) return;
    try {
        const key = 'abs:quick';
        const saved = JSON.parse(globalThis.localStorage.getItem(key));
        if (step === 'made') {
            if (saved?.id === user.id) return;
            globalThis.localStorage.setItem(key, JSON.stringify({ id: user.id, day: calendarDay(Date.parse(user.createdAt) || now), safe: false, back: false, kept: false }));
            count('quick_made');
            return;
        }
        if (saved?.id !== user.id || saved[step]) return;
        if (step === 'safe' ? user.needsPassword : dayNumber(now) <= saved.day) return;
        const first = !saved.kept;
        saved[step] = saved.kept = true;
        globalThis.localStorage.setItem(key, JSON.stringify(saved));
        count(step === 'safe' ? 'quick_password' : 'quick_back');
        if (first) count('quick_kept');
    } catch { /* Storage unavailable. */ }
}
