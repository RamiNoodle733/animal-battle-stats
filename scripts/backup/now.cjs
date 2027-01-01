'use strict';

// One more copy right now, for example before a release that changes saved data. With `light` as the last word it leaves the visit log out.
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const { request } = require('./get.cjs');

async function copyNow(keyFile, pause = 10000, light = false) {
    const { sign } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
    const list = async () => {
        const all = await (await request(sign, '/api/backup/list')).json();
        return { failed: all.failed, copies: light ? all.light : all.copies };
    };
    const known = new Set((await list()).copies.map(c => c.id));
    if (!(await (await request(sign, '/api/backup/start' + (light ? '?light=1' : ''), 'POST')).json()).started) console.log('One is already running.');
    for (const end = Date.now() + 15 * 60000; Date.now() < end;) {
        await sleep(pause);
        const { copies, failed } = await list();
        const copy = copies.find(c => !known.has(c.id));
        if (copy) return copy;
        if (failed) throw new Error(failed);
    }
    throw new Error('no new copy within 15 minutes');
}

if (require.main === module) {
    const light = process.argv[3] === 'light';
    copyNow(process.argv[2], undefined, light).then(copy => {
        console.log(light ? 'A light copy:' : 'A whole copy:', copy.bytes, 'bytes,', new Date(copy.made).toISOString());
    }).catch(error => {
        console.error('No new copy:', error.message);
        process.exitCode = 1;
    });
}
module.exports = { copyNow };
