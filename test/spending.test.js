'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSpending } = require('../server/spending');

const DAY = 24 * 60 * 60 * 1000;
const meter = (options = {}) => {
    const lines = [];
    let time = 1e12;
    const spending = createSpending({ now: () => time, each: 10000, all: 50000, log: { error: line => lines.push(line) }, ...options });
    return { spending, lines, later: ms => { time += ms; } };
};

test('one address that takes too much gets nothing more, the others go on', () => {
    const { spending } = meter();
    assert.equal(spending.over('1.1.1.1'), null);
    spending.add('1.1.1.1', 8000);
    assert.equal(spending.over('1.1.1.1'), null);
    spending.add('1.1.1.1', 500); // and a thousand for the answer itself, twice
    assert.equal(spending.over('1.1.1.1'), 429);
    assert.equal(spending.over('2.2.2.2'), null);
});

test('many small answers count too', () => {
    const { spending } = meter();
    for (let i = 0; i < 10; i++) spending.add('1.1.1.1', 0);
    assert.equal(spending.over('1.1.1.1'), 429);
});

test('above the day’s ceiling nobody gets anything, the log says it once, and a day later all is open again', () => {
    const { spending, lines, later } = meter();
    for (let i = 0; i < 10; i++) spending.add(`1.1.1.${i}`, 4000);
    assert.equal(spending.megabytes(), 0);
    assert.equal(spending.biggest(), 0);
    assert.equal(spending.over('9.9.9.9'), 503);
    assert.equal(spending.over('8.8.8.8'), 503);
    assert.equal(lines.length, 1);
    assert.ok(!/\d+\.\d+\.\d+\.\d+/.test(lines[0]), 'no address in the log');
    later(DAY);
    assert.equal(spending.over('9.9.9.9'), null);
});

test('it remembers at most fifty thousand addresses and keeps those that took much', () => {
    const { spending } = meter({ each: 1e6, all: 1e12 });
    spending.add('big', 999000);
    for (let i = 0; i < 50010; i++) spending.add('small ' + i, 1);
    assert.equal(spending.over('big'), 429);
});

test('the real numbers: a player is far below both, and the worst day costs about a dollar and a half', () => {
    const spending = createSpending({ log: { error() {} } });
    for (let i = 0; i < 300; i++) spending.add('1.1.1.1', 2000);
    assert.equal(spending.over('1.1.1.1'), null);
    spending.add('2.2.2.2', 1e9);
    assert.equal(spending.biggest(), 1000);
    assert.equal(spending.over('2.2.2.2'), 429);
    for (let i = 0; i < 9; i++) spending.add('3.3.3.' + i, 1e9);
    assert.equal(spending.over('1.1.1.1'), 503);
});
