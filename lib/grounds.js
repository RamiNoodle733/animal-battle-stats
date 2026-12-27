'use strict';

const grounds = require('../data/grounds.json');
const { progressOf } = require('./xpSystem');

function placeOf(user) {
    const { level } = progressOf(user);
    const open = grounds.filter(place => place.level <= level);
    return (open.find(place => place.slug === user?.economy?.place) || open.at(-1))?.slug || null;
}

function canPick(user, slug) {
    const place = grounds.find(item => item.slug === slug);
    return Boolean(place && place.level <= progressOf(user).level);
}

module.exports = { placeOf, canPick };
