'use strict';

// The Animal Ladder on the server. A browser sends the animals somebody climbed, and every step is fought again here. How high that
// goes is what counts; nothing the browser says about the result is read. How long it took can't be proven, so a day pays for no more
// than PAY.most animals (astro/src/lib/ladder.mjs).

const engine = require('../js/battle-engine.js');
const { loadFighters } = require('./extreme');
const { START, WAITING, heightOf, inGame } = require('../astro/src/lib/ladder.mjs');

let models = null;
async function loadModels() {
    models ||= new Map([...(await loadFighters()).land].filter(([slug]) => inGame(slug)));
    return models;
}

// The ladders that hold, { start, chain } each: one that was just climbed, or a guest's when they make an account.
async function checkLadders({ ladders } = {}) {
    if (!Array.isArray(ladders)) return [];
    const all = await loadModels();
    return ladders.slice(0, WAITING).flatMap((ladder) => {
        const { start = START, chain } = ladder || {};
        if (typeof start !== 'string' || !Array.isArray(chain) || !chain.every((slug) => typeof slug === 'string')) return [];
        return heightOf(engine, all, chain, start) ? [{ start, chain: [...chain] }] : [];
    });
}

module.exports = { checkLadders };
