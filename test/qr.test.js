'use strict';

// The QR code on the streamer's screen (astro/src/lib/qr.mjs). The code below was read back by jsQR and is, square for
// square, what the qrcode package makes of the same address (both checked on December 23, 2026).
const test = require('node:test');
const assert = require('node:assert/strict');

const READ = '1fddc77f 10501941 174bf75d 175fa95d 17483e5d 104ac741 1fd5557f 00187b00 16e52f4b 13b143f1 1f414006 1313a7f1 19788c0c 010e3247 025b4ea7 04016582 076fe7ba 08b9e12e 1457bc84 063d7c54 0aca3ffc 00125f1f 1fdb475a 1050f518 174809f7 175ef1b9 17584425 104cd3ba 1fd023a2';

test('a room’s address becomes the code that was read back', async () => {
    const { makeQr, qrSvg } = await import('../astro/src/lib/qr.mjs');
    const grid = makeQr('https://animalbattlestats.com/join?c=40721');
    assert.equal(grid.map((row) => parseInt(row.map(Number).join(''), 2).toString(16).padStart(8, '0')).join(' '), READ);
    assert.deepEqual([makeQr('a').length, makeQr('x'.repeat(26)).length, makeQr('x'.repeat(42)).length, makeQr('x'.repeat(43))], [21, 25, 29, null]);
    const drawing = qrSvg('https://animalbattlestats.com/join?c=40721', 'Join');
    assert.match(drawing, /^<svg viewBox="-4 -4 37 37" role="img" aria-label="Join"/, 'four white squares on every side');
    assert.equal([...drawing.matchAll(/v1h-(\d+)z/g)].reduce((sum, [, run]) => sum + Number(run), 0), grid.flat().filter(Boolean).length, 'every dark square is drawn once');
    assert.equal(qrSvg('x'.repeat(43), 'Join'), '');
});
