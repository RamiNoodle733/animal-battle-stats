'use strict';

const grounds = require('../data/grounds.json');
const { progressOf } = require('./xpSystem');
const { goldOpen } = require('./win-sets');

function placeOf(user, kept) {
    if (user?.economy?.place === 'gold' && goldOpen(user, kept)) return 'gold';
    const level = user?.prestige > 0 ? 100 : progressOf(user).level;
    const open = grounds.filter(place => place.level <= level);
    return (open.find(place => place.slug === user?.economy?.place) || open.at(-1))?.slug || null;
}

function canPick(user, slug, kept) {
    if (slug === 'gold') return goldOpen(user, kept);
    const place = grounds.find(item => item.slug === slug);
    return Boolean(place && (user?.prestige > 0 || place.level <= progressOf(user).level));
}

module.exports = { placeOf, canPick };
