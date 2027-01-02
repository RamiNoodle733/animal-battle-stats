import { OPEN, TITLE } from '../astro/src/lib/heard.mjs';
// Device and server both count finished rounds. Only the server decides which rows are public.
export const titles = {
    ton: 'One Ton', mystery: 'Mystery Fighter', rare: TITLE, zoom: 'Way Too Close', common: 'Common Spawn',
    size: 'Wrong Size', beat: 'Could you beat it?', bracket: 'Tournament bracket', lion: 'Don’t Wake the Lion'
};
// Fight calls already have server ballots. They never enter the round upload queue.
export const games = Object.keys(titles);
titles.calls = 'Who would win?';
export const privateGames = ['ton', 'zoom', 'beat', 'lion'];
export const identity = row => row.game + ':' + row.key;
export function makeRow({ game, d, code, id, tongue = 'en' }, v) {
    const key = (id != null ? 'i' + id : code ? 'c' + code : 'd' + d) + (game === 'rare' ? ':' + tongue : '');
    return { game, key, d, v, own: privateGames.includes(game) };
}

export function dailyRow(game, played) {
    const { day: d, tries, found, picks, tongue } = played;
    const v = game === 'mystery' ? { tries, found } : { picks: picks.filter(Boolean) };
    return makeRow({ game, d, tongue }, v);
}

// These are private notes from old browsers, never verified scores or extra finishes.
const limits = { rare: 700, size: 500, zoom: 500, common: 30, mystery: Number.MAX_SAFE_INTEGER };
export function oldBests(values) {
    return Object.fromEntries(Object.entries(limits).filter(([game, max]) =>
        integer(values?.[game], max) && values[game] > 0).map(([game]) => [game, values[game]]));
}

const integer = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const text = s => typeof s === 'string' && s.length > 0 && s.length <= 180;
const photo = id => !id || (typeof id === 'string' && /^[a-z0-9_-]+$/i.test(id));
const list = (items, n, check) => Array.isArray(items) && items.length === n && items.every(check);
const namedAnimal = p => Array.isArray(p) && text(p[0]) && photo(p[1]);
const looks = [100, 80, 60, 40, 20, 10, 0];

export function valid(row) {
    if (!row || !text(row.key) || !integer(row.d, Number.MAX_SAFE_INTEGER) || !row.v) return false;
    const { game, v } = row;
    switch (game) {
        case 'mystery': return typeof v.found === 'boolean' && Array.isArray(v.tries) && v.tries.length > 0 &&
            v.tries.length <= 8 && (v.found || v.tries.length === 8) && v.tries.every(text) && new Set(v.tries).size === v.tries.length;
        case 'rare': return Array.isArray(v.picks) && v.picks.length <= 7 &&
            v.picks.every(p => Array.isArray(p) && text(p[0]) && integer(p[1], 100) && photo(p[2]));
        case 'zoom': return list(v.got, 5, n => looks.includes(n));
        case 'common': return list(v.boards, 3, board => Array.isArray(board) && board.length <= 10 && board.every(namedAnimal)) &&
            (v.others === undefined || (Array.isArray(v.others) && v.others.every(namedAnimal)));
        case 'size': return list(v.scores, 5, n => integer(n, 100));
        case 'beat': return integer(v.yes, 20) && (v.yes === 0 || (text(v.slug) && Number.isFinite(v.kg) && v.kg > 0));
        case 'bracket': return integer(v.right, 15) && typeof v.champion === 'boolean';
        case 'lion': return integer(v.points, 1000000) && typeof v.won === 'boolean';
        default: return false;
    }
}

export function mergeRows(...sets) {
    const seen = new Set();
    return sets.flat().filter(row => {
        if (!valid(row) || seen.has(identity(row))) return false;
        seen.add(identity(row));
        return true;
    });
}

export function addGames(rows, { economy = {}, best = {}, publicDay } = {}) {
    const stats = {};
    const seen = new Set();
    const counts = new Map();
    const totals = {};
    let streak = 0;
    let sizeError = 0;
    function add(game, key, value) {
        if (seen.has(game + ':' + key)) return;
        seen.add(game + ':' + key);
        const s = stats[game] ||= { rounds: 0 };
        s.rounds++;
        if (!value) return; // Old list and bracket saves know only the ID.
        const v = value;
        const bump = (field, n) => { s[field] = (s[field] || 0) + Number(n); };
        const high = n => { s.best = Math.max(s.best || 0, n); };
        const total = n => { totals[game] = (totals[game] || 0) + n; };
        function named(name, image) {
            const id = game + ':' + (image || name.toLowerCase());
            const times = (counts.get(id) || 0) + 1;
            counts.set(id, times);
            if (times > (s.favorite?.times || 0)) s.favorite = { name, image, times };
        }
        if (game === 'mystery') {
            const tries = v.n ?? v.tries.length;
            bump('found', v.found);
            bump('first', v.found && tries === 1);
            if (v.found) s.fewest = Math.min(s.fewest ?? 8, tries);
            total(tries);
            if (publicDay === undefined || !key.startsWith('d') || Number(key.slice(1)) < publicDay) for (const slug of v.tries || []) named(slug);
        } else if (game === 'rare') {
            const points = v.points ?? v.picks.reduce((sum, pick) => sum + pick[1], 0);
            if (!v.untimed) high(points);
            total(points);
            // A public profile must not give away an unfinished day, even across time zones.
            if (OPEN && publicDay !== undefined && key.startsWith('d') && Number(key.slice(1).split(':')[0]) >= publicDay) return;
            for (const [name, score, image] of v.picks || []) {
                named(name, image);
                if (!s.rarest || score > s.rarest.points) s.rarest = { name, points: score, image };
            }
        } else if (game === 'zoom') {
            for (const points of v.got) {
                bump('found', points > 0);
                bump('first', points === 100);
                total(Math.min(6, looks.indexOf(points) + 1));
                streak = points ? streak + 1 : 0;
                s.run = Math.max(s.run || 0, streak);
            }
            high(v.got.reduce((a, b) => a + b, 0));
        } else if (game === 'common') {
            for (const [name, image] of v.others || []) named(name, image);
            for (const board of v.boards) {
                bump('boards', 1);
                high(board.length);
                total(board.length);
                for (const [name, image] of board) named(name, image);
            }
        } else if (game === 'size') {
            sizeError += v.off;
            const points = v.scores.reduce((a, b) => a + b, 0);
            high(points);
            total(points);
            s.perfect = Math.max(s.perfect || 0, v.scores.filter(n => n === 100).length);
        } else if (game === 'beat') {
            bump('yes', v.yes);
            if (v.yes && v.kg > (s.heaviest?.kg || 0)) s.heaviest = { name: v.slug, kg: v.kg };
        } else if (game === 'bracket') {
            bump('calls', 15);
            bump('right', v.right);
            bump('champions', v.champion);
            high(v.right);
            s.percent = Math.round(100 * s.right / s.calls);
        } else if (game === 'lion') {
            bump('won', v.won);
            high(v.points);
        }
    }
    const own = publicDay === undefined;
    const rounds = economy.lifetime?.matchup_call;
    if (own && rounds > 0) {
        stats.calls = { rounds, right: economy.lifetime.call_correct || 0,
            best: economy.call?.best || 0, streak: economy.call?.streak || 0 };
    }
    // One Ton already replays and keeps its runs atomically, including unpaid runs.
    if (own && economy.ton?.runs) {
        const { runs, best, pounds, favorite, miss, waste } = economy.ton;
        stats.ton = { rounds: runs, best, pounds, favorite, miss, waste };
    }
    const full = mergeRows(rows.filter(r => own || (r && !r.own && !privateGames.includes(r.game))));
    for (const row of full) add(row.game, row.key, row.v);
    for (const [d, n] of economy.mystery?.days || []) {
        if (integer(n, 8)) add('mystery', 'd' + d, { n: n || 8, found: !!n });
    }
    // Older Rare saves kept one score a day and only the latest language.
    const rare = economy.rare;
    const rareDays = new Set(full.filter(r => r.game === 'rare' && r.key.startsWith('d'))
        .map(r => r.d + ':' + r.v.picks.reduce((sum, p) => sum + p[1], 0)));
    for (const [d, points] of rare?.days || []) {
        if (!integer(points, 700)) continue;
        const key = 'd' + d + ':';
        if (rare.game?.day !== d && rareDays.has(d + ':' + points)) continue;
        add('rare', key + (rare.game?.day === d && rare.game.tongue || 'en'), { points });
    }
    if (stats.rare && (!OPEN || publicDay === undefined || rare?.last < publicDay) && rare?.rarest && rare.rarest[1] > (stats.rare.rarest?.points || 0)) {
        stats.rare.rarest = { name: rare.rarest[0], points: rare.rarest[1] };
    }
    for (const game of own ? ['bracket', 'beat'] : ['bracket']) {
        for (const id of economy[game]?.done || []) add(game, 'i' + id);
    }
    if (own && economy.lion?.played) {
        const s = stats.lion ||= {};
        const before = economy.lion.beforeRecord || economy.lion;
        s.rounds = Math.max((s.rounds || 0) + before.played, economy.lion.played);
        s.won = Math.max((s.won || 0) + (before.won || 0), economy.lion.won || 0);
    }
    for (const [game, sum] of Object.entries(totals)) {
        const s = stats[game];
        const units = game === 'zoom' || game === 'size' ? 5 * s.rounds : s.boards || s.rounds;
        if (s.rounds > 1) s.average = Math.round(10 * sum / units) / 10;
        if (game === 'size' && s.rounds > 1 && Number.isFinite(sizeError)) s.off = Math.round(1000 * sizeError / units) / 10;
    }
    if (rare?.top && integer(rare.top, 700)) {
        const s = stats.rare ||= { rounds: 0 };
        s.best = Math.max(s.best || 0, rare.top);
    }
    if (own) for (const [game, n] of Object.entries(oldBests(best))) {
        const s = stats[game] ||= { rounds: 0 };
        if (game === 'mystery') s.run = n;
        else if (game === 'common') s.setBest = n;
        else if (n > (s.best || 0)) s.deviceBest = n;
    }
    return stats;
}
