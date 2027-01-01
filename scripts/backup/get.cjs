'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { END } = require('../../lib/backup');

function signature(sign, route, seconds = Math.floor(Date.now() / 1000), method = 'GET') {
    const message = Buffer.from('abs-backup:' + method + ':' + route + ':' + seconds);
    return seconds + '.' + crypto.sign(null, message, sign).toString('base64');
}

async function request(sign, route, method = 'GET') {
    const response = await fetch('https://animalbattlestats.com' + route, {
        method, headers: { 'x-abs-owner': signature(sign, route, undefined, method) }, redirect: 'error', signal: AbortSignal.timeout(20 * 60000)
    });
    if (response.status !== 200) throw new Error('download');
    return response;
}

async function download(keyFile, folder, rank = 1, light = false) {
    const { sign } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
    return fetchCopy(sign, folder, rank, light);
}

async function fetchCopy(sign, folder, rank = 1, light = false) {
    const all = await (await request(sign, '/api/backup/list')).json();
    const copy = (light ? all.light : all.copies).filter(c => c.whole === (light ? 2 : 1)).sort((a, b) => b.made - a.made)[rank - 1];
    if (!copy || !/^[a-f0-9-]{36}$/.test(copy.id) || !Number.isSafeInteger(copy.bytes) ||
        copy.bytes < 1 || copy.bytes > 400000000 || !Number.isSafeInteger(copy.made)) throw new Error('list');
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = path.join(folder, copy.id + '.abs');
    const temp = file + '.' + crypto.randomUUID() + '.part';
    const hash = crypto.createHash('sha256');
    let bytes = 0, tail = Buffer.alloc(0);
    try {
        const response = await request(sign, '/api/backup/get?copy=' + copy.id);
        await pipeline(response.body, async function* (chunks) {
            for await (const chunk of chunks) {
                bytes += chunk.length;
                if (bytes > copy.bytes) throw new Error('length');
                hash.update(chunk);
                tail = Buffer.concat([tail, chunk.slice(-END.length)]).subarray(-END.length);
                yield chunk;
            }
        }, fs.createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
        if (bytes !== copy.bytes || hash.digest('hex') !== copy.sha256 || !tail.equals(END)) throw new Error('checksum');
        fs.renameSync(temp, file);
        return { ...copy, file };
    } finally {
        fs.rmSync(temp, { force: true });
    }
}

if (require.main === module) {
    const more = process.argv.slice(4);
    download(process.argv[2], process.argv[3], Number(more.find(Number) || 1), more.includes('light')).then(copy => {
        console.log(path.basename(copy.file), copy.bytes, new Date(copy.made).toISOString());
    }).catch(() => {
        console.error('No verified copy downloaded.');
        process.exitCode = 1;
    });
}
module.exports = { download, fetchCopy, request, signature };
