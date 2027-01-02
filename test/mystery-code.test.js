'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../data/mystery-fighters.json');
const codes = require('../data/mystery-codes.json');
const { codeOf, wasHidden } = require('../astro/src/lib/mystery-code.mjs');

test('two characters say whether the last guess was the hidden animal, on every day of the list and after it starts over', () => {
    assert.deepEqual(codes, { first: plan.first, order: plan.order.map(codeOf).join('') });
    for (let day = plan.first; day < plan.first + 2 * plan.order.length; day++) {
        assert.ok(wasHidden(plan.order[(day - plan.first) % plan.order.length], day, codes), 'day ' + day);
    }
});

test('another animal hardly ever passes for the hidden one', () => {
    const slugs = plan.order;
    let wrong = 0, asked = 0;
    for (let i = 0; i < slugs.length; i++) for (const slug of slugs) {
        if (slug === slugs[i]) continue;
        asked++;
        if (wasHidden(slug, plan.first + i, codes)) wrong++;
    }
    assert.ok(wrong / asked < 1 / 500, wrong + ' of ' + asked);
    assert.ok(!wasHidden(undefined, plan.first, codes));
});
