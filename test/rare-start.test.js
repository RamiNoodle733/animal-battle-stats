'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const read = file => readFileSync('astro/src/scripts/' + file + '.js', 'utf8');
const game = read('rare-spawn');
const guard = read('site').match(/export (function freshPage\(\) \{[\s\S]*?\n\})/)[1];
// Run the real Play listener and startup chain, with the language file under test control.
const boot = game.slice(game.indexOf('let ready = english'), game.indexOf("file(english ? 'ladders'"))
    .replace('export function', 'function').replaceAll('import(', 'load(').replace('Promise.all([', 'pending = Promise.all([');
const noop = () => {};

function start(code) {
    const play = new EventTarget();
    const { promise, resolve, reject } = Promise.withResolvers();
    const box = { isConnected: true, dataset: { phase: 'start', failed: 'offline' } };
    const state = {
        code, box, answers: null, fields: [], left: false, english: false, roadLook: true, endless: false,
        taps: 0, reloads: 0, now: 0, messages: [], performance: { now: () => state.now },
        document: { querySelector: () => state.dialog, querySelectorAll: () => state.fields },
        location: { reload: () => state.reloads++ }, toast: text => state.messages.push(text),
        $: key => key === 'play' ? play : new EventTarget(), addEventListener: noop,
        GAMES: { ['../../../data/rare/abroad/' + code + '/game.json']: () => promise },
        ROADS: { ['../../../data/rare/abroad/road/' + code + '.json']: () => ({ default: {} }) },
        load: () => ({ makeTongue: noop, makeRoad: noop }), scoreVisitor: Promise.resolve(null), NEAR: {},
        ask: () => state.taps++, dayNumber: () => 1, open: noop, speak: noop, translateDays: noop, say: noop, getCredits: noop
    };
    runInNewContext(guard + '\n' + boot, state);
    return Object.assign(state, { play, tap: () => play.dispatchEvent(new Event('click')),
        fail: () => reject(new Error('offline')), succeed: () => resolve({ default: { plan: { first: 1 } } }) });
}

for (const [code, label] of [['ar', 'حاول مرة أخرى'], ['ja', 'もう一度']]) {
    test(code + ' interrupted Drive waits for a guarded manual retry', async () => {
        const s = start(code);
        s.tap();
        s.fail();
        await s.pending;
        assert.equal(s.play.textContent, label);
        assert.deepEqual(s.messages, ['offline']);
        assert.equal(s.reloads, 0);
        s.fields = [{ offsetParent: {}, value: 'draft', defaultValue: '' }];
        s.tap();
        s.fields = [];
        s.now += 1100;
        s.dialog = true;
        s.tap();
        assert.equal(s.reloads, 0);
        s.dialog = false;
        s.now += 1100;
        s.tap();
        s.tap();
        assert.equal(s.reloads, 1);
        assert.equal(s.taps, 0);
    });

    test(code + ' slow Drive starts once and a stale failure does nothing', async () => {
        const s = start(code);
        s.tap();
        s.now += 60000;
        s.tap();
        s.succeed();
        await s.pending;
        assert.equal(s.taps, 1);
        assert.equal(s.reloads, 0);
        assert.deepEqual(s.messages, []);
        const stale = start(code);
        stale.tap();
        stale.box.isConnected = false;
        stale.fail();
        await stale.pending;
        stale.tap();
        assert.equal(stale.play.textContent, undefined);
        assert.deepEqual(stale.messages, []);
        assert.equal(stale.reloads, 0);
    });
}
