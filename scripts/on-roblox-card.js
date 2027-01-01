'use strict';

// The card under a finished round (components/OnRoblox.astro), looked at by the tests of games.
const assert = require('node:assert/strict');
const path = require('node:path');
const { AGES, DUEL, ROBLOX_GAMES, playUrl } = require('../astro/src/lib/five.mjs');

module.exports = async function cardUnder(page, words, called) {
    const card = page.locator('[data-on-roblox]');
    assert.equal(await card.count(), 1);
    assert.equal(await card.isVisible(), true, 'a finished round shows it');
    const link = card.locator('a');
    const id = await link.getAttribute('data-roblox-game');
    const shown = ROBLOX_GAMES.find((each) => each.id === id);
    assert.ok(shown, id);
    assert.equal(await link.getAttribute('href'), playUrl(shown));
    assert.equal(await link.getAttribute('data-roblox-place'), 'round');
    const fixed = DUEL && await card.evaluate(node => Boolean(node.closest('[data-extreme], [data-own]')));
    if (fixed) assert.equal(id, DUEL.id);
    assert.equal(await card.locator('[data-on-roblox-says]').textContent(), fixed ? 'Now challenge a friend on Roblox.' : `${words} ${shown.dare}`);
    if (shown.film === false) assert.equal(await card.locator('[data-film], video').count(), 0);
    assert.match(await card.locator('small').textContent(), new RegExp(`players ${AGES} and older for now`));
    // Below the buttons of the round itself, and nothing lies over anything.
    const [top, last] = await card.evaluate((box) => {
        const view = box.parentElement;
        const buttons = [...view.querySelectorAll('.btn-gold, .btn-white')].filter((each) => each.offsetWidth && !box.contains(each) && (each.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING));
        return [box.getBoundingClientRect().top, Math.max(0, ...buttons.map((each) => each.getBoundingClientRect().bottom))];
    });
    assert.ok(last > 0 || top > 0, 'there is a round above it');
    assert.ok(top >= last, `the card begins at ${top}, the last button ends at ${last}`);
    if (process.env.SHOTS && called) {
        await card.evaluate((box) => box.scrollIntoView({ block: 'center' }));
        await page.waitForFunction(() => { const picture = document.querySelector('[data-on-roblox] img'); return picture.complete && picture.naturalWidth; });
        await page.screenshot({ path: path.join(process.env.SHOTS, `roblox-${called}.png`) });
    }
    return id;
};
