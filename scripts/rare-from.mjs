// node scripts/rare-from.mjs 11. Keep both generations of challenge deals immutable.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { latestDay } from '../lib/game-day.mjs';
import { ABROAD } from '../astro/src/lib/rare-abroad.mjs';
import { smallRoad } from '../astro/src/lib/rare-editions.mjs';
import { banks, calendar, CHANGE, edition } from './rare-calendar.mjs';

export function moveFrom(day, root = '.', now = Date.now()) {
    const file = name => path.join(root, name);
    const read = name => fs.readFileSync(file(name), 'utf8');
    const source = 'astro/src/lib/heard.mjs', test = 'test/rare-easier.test.js', data = 'data/rare-days.json';
    const old = JSON.parse(read(data));
    if (!Number.isSafeInteger(day) || day <= latestDay(now) || day < old.first || day >= old.repeatFrom)
        throw new Error('Choose an earlier day that has not begun anywhere yet.');
    const e = edition('en');
    e.plan = old;
    const next = calendar(e, banks(e), day);
    next.drives = old.drives || old.days.slice(old.repeatFrom - old.first);
    const foreign = ABROAD.filter(code => !smallRoad(code)).map(code => [code, JSON.parse(read('data/rare/abroad/' + code + '/game.json')).plan]);
    const plans = [['en', next], ...foreign];
    const hash = values => createHash('sha256').update(JSON.stringify(values)).digest('hex');
    const rows = plans.map(([code, p]) => [code, p.first, p.days.slice(0, (code === 'en' ? day : CHANGE) - p.first)]);
    const pins = [hash(rows), hash(plans.map(([, p]) => p.dealt))];
    const tests = read(test).replace(/[a-f0-9]{64}/g, () => pins.shift());
    const heard = read(source).replace('export const FROM = ' + old.repeatFrom + ';', 'export const FROM = ' + day + ';');
    if (pins.length || heard === read(source)) throw new Error('The switch or test pins do not match this calendar.');
    const newline = read(data).includes('\r\n') ? '\r\n' : '\n';
    for (const [name, text] of [[data, JSON.stringify(next, null, 1).replaceAll('\n', newline) + newline], [source, heard], [test, tests]])
        fs.writeFileSync(file(name), text);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) moveFrom(Number(process.argv[2]));
