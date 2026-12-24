'use strict';

// Phones that aren't new, and pages opened inside another app.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = path.join(__dirname, '..', 'astro', 'src');
const base = fs.readFileSync(path.join(src, 'layouts', 'Base.astro'), 'utf8');

test('what an iPhone before iOS 15.4 lacks is there before any other script, and works the same', () => {
    const standIns = base.match(/<script is:inline>(\(function[\s\S]*?)<\/script>/);
    assert.equal(base.indexOf('<script'), standIns.index, 'nothing comes before it');
    const phone = vm.createContext({});
    vm.runInContext('delete Array.prototype.at; delete String.prototype.at; delete Array.prototype.findLast; delete Object.hasOwn;', phone);
    vm.runInContext(standIns[1], phone);
    const here = 'JSON.stringify([[1, 2, 3].at(-1), [1].at(5), [1, 2].at(-3), "abc".at(-2), [7, 8].at(), [1, 2, 3, 4].findLast((n) => n % 2), [2].findLast((n) => n % 2), Object.hasOwn({ a: 1 }, "a"), Object.hasOwn({}, "toString"), Object.keys([7])])';
    assert.ok(!vm.runInContext('String([].at) + [].findLast + Object.hasOwn', phone).includes('native code'));
    assert.equal(vm.runInContext(here, phone), vm.runInNewContext(here));
    const modern = vm.createContext({});
    vm.runInContext(standIns[1], modern);
    assert.ok(vm.runInContext('String([].at)', modern).includes('native code'), 'a newer phone keeps its own');
});

test('no script a browser loads has a (?<= or (?<! written out: before iOS 16.4 that stops the whole file', () => {
    const seen = new Set();
    const follow = (file) => {
        if (seen.has(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return;
        seen.add(file);
        const code = fs.readFileSync(file, 'utf8');
        for (const [line] of code.matchAll(/^.*\(\?<[=!].*$/gm)) assert.match(line, /new RegExp\(|^\s*\/\//, `${path.relative(src, file)}: ${line.trim()}`);
        for (const [, from] of code.matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)) follow(path.join(path.dirname(file), from));
    };
    for (const name of fs.readdirSync(path.join(src, 'scripts'))) follow(path.join(src, 'scripts', name));
    assert.ok(seen.size > 60, `only ${seen.size} files`);
});

test('inside another app or in a browser of its own', async () => {
    const { insideApp } = await import('../astro/src/lib/in-app.mjs');
    const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
    const ANDROID = 'AppleWebKit/537.36 (KHTML, like Gecko)';
    for (const agent of [
        `${IOS} Mobile/22B83 musical_ly_37.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US BytedanceWebview/d8a21c6`,
        `${IOS} Mobile/22B83 Instagram 360.0.0.30.100 (iPhone14,2; iOS 18_1; en_US; en; scale=3.00; 1170x2532; 672535977)`,
        `${IOS} Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.40.108;FBDV/iPhone14,2]`,
        `${IOS} Mobile/22B83`,
        `${IOS} Version/18.1 Mobile/15E148 Safari/604.1 Snapchat/13.17.0.38`,
        `Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A.231005.007; wv) ${ANDROID} Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 musical_ly_2023705030`,
        `Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) ${ANDROID} Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36`
    ]) assert.equal(insideApp(agent), true, agent);
    for (const agent of [
        `${IOS} Version/18.1 Mobile/15E148 Safari/604.1`,
        `${IOS} CriOS/131.0.6778.103 Mobile/15E148 Safari/604.1`,
        `${IOS} GSA/346.0.704810410 Mobile/15E148 Safari/604.1`,
        `Mozilla/5.0 (Linux; Android 10; K) ${ANDROID} Chrome/131.0.0.0 Mobile Safari/537.36`,
        `Mozilla/5.0 (Linux; Android 10; K) ${ANDROID} SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36`,
        `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${ANDROID} Chrome/131.0.0.0 Safari/537.36`,
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
        'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0'
    ]) assert.equal(insideApp(agent), false, agent);
    assert.equal(insideApp(`${IOS} Mobile/22B83`, true), false, 'on the home screen');
});
