'use strict';

const { placeOf } = require('./grounds');
const { collectionSummary } = require('./collection');
const { setMark } = require('./win-sets');
const { WIN_KEEP } = require('../astro/src/lib/win-keep.mjs');
const { ITEM_BY_ID, dayIndex, earnedTitles, extremeState, nextTitle, normalizeEconomy } = require('./economy');
const { unpackGrades } = require('./extreme-pay.mjs');
const { history, cardGames } = require('./daily-run.mjs');
const { isMachineName } = require('./names');
const { isNameHidden, publicUsername } = require('./moderation');

// Display names can differ from login names. Only the current, visible account
// supplies a profile route; anonymous posts never call this a public identity.
function publicProfileUrl(user) {
    if (!user || typeof user.username !== 'string' || !user.username || isNameHidden(user)) return null;
    return `/profile/${encodeURIComponent(publicUsername(user))}`;
}

function needsPublicName(user) {
    if (user.requiresUsernameChange) return false;
    // Whoever already gave themselves a display name keeps it and isn't asked.
    if (isMachineName(user.username)) return !user.displayName || isMachineName(user.displayName);
    return user.publicNameChosen === false;
}

// Only public awards from the account. Rankings never have to read rounds.
function publicSigns(user) {
    return { ...require('./vip').sign(user), ...setMark(user) };
}

// The title and frame someone is wearing.
function publicLooks(user) {
    const eco = normalizeEconomy(user.economy);
    return { ...publicSigns(user), place: placeOf(user), title: ITEM_BY_ID.get(eco.title)?.name || null, frame: eco.frame || null };
}

// Five weeks of the calendar.
const SHOWN_DAYS = 35;
const WON = ['extreme', 'high', 'mid', 'low', 'no'];

// The animals someone keeps winning Extreme Diff with. Everyone else sees them without today's picks,
// which would give away the day's answers.
function mainsOf(save, today, own) {
    const wins = { ...save.wins };
    const row = save.days.at(-1);
    const [day, , letters] = Array.isArray(row) ? row : [];
    if (!own && day >= today && save.game?.day === day && Array.isArray(save.game.picks)) {
        const grades = unpackGrades(letters);
        save.game.picks.forEach((slug, index) => { if (slug && WON.includes(grades[index])) wins[slug] -= 1; });
    }
    return Object.entries(wins).filter(([, count]) => count > 1)
        .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).slice(0, 3).map(([slug, count]) => ({ slug, count }));
}

// What a profile shows of someone's play: Extreme Diff, the titles they earned and their cards.
// own: they are looking at their own.
function showcase(economy, { own = false, now = Date.now(), kept } = {}) {
    const eco = normalizeEconomy(economy, dayIndex(now));
    const { day, streak, saving, best, played, top, average } = extremeState(eco, now);
    const save = eco.extreme;
    const calendar = history(eco, day).slice(-SHOWN_DAYS);
    return {
        extreme: { day, streak, saving, best, played, top, average, days: save ? save.days.filter(Array.isArray).slice(-SHOWN_DAYS) : [],
            ...(eco.mystery || eco.rare || cardGames.some(code => eco[code]) ? { calendar } : {}) },
        mains: save ? mainsOf(save, day, own) : [],
        titles: earnedTitles(eco),
        ...(own ? { nextTitle: nextTitle(eco, now) } : {}),
        collection: { ...collectionSummary(eco, { kept }), ...(WIN_KEEP && kept && { kept }) }
    };
}

module.exports = { publicSigns, publicLooks, publicProfileUrl, needsPublicName, showcase };
