// Web push (edge/push.mjs): the message only one browser can read, checked against the example in its standard, and our signature.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const loaded = import('../edge/push.mjs');
// RFC 8291, appendix A
const EXAMPLE = {
    words: 'When I grow up, I want to be a watermelon',
    browser: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    ours: { open: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' },
    message: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};

test('a message is closed the way the standard’s own example is', async () => {
    const { packed, sealed, unpacked } = await loaded;
    const { open, d, salt } = EXAMPLE.ours;
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const [x, y] = [packed(unpacked(open).slice(1, 33)), packed(unpacked(open).slice(33))];
    const pair = {
        privateKey: await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d }, curve, false, ['deriveBits']),
        publicKey: await crypto.subtle.importKey('raw', unpacked(open), curve, true, [])
    };
    assert.equal(packed(await sealed(EXAMPLE.words, EXAMPLE.browser, { pair, salt: unpacked(salt) })), EXAMPLE.message);
    const [one, two] = [await sealed('hi', EXAMPLE.browser), await sealed('hi', EXAMPLE.browser)];
    assert.notDeepEqual(one, two, 'every message has a key and a salt of its own');
});

test('our signature: for this push service, for half a day, and it checks out with the open key', async () => {
    const { newKeys, signature, unpacked } = await loaded;
    const keys = await newKeys();
    const now = Date.UTC(2026, 11, 25, 12);
    const header = await signature('https://fcm.googleapis.com/fcm/send/abc:def', keys, now);
    const [, token, open] = header.match(/^vapid t=([\w.-]+), k=([\w-]+)$/);
    assert.equal(open, keys.open);
    assert.equal(unpacked(open).length, 65);
    const [head, claims, signed] = token.split('.');
    const read = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());
    assert.deepEqual(read(head), { typ: 'JWT', alg: 'ES256' });
    assert.deepEqual(read(claims), { aud: 'https://fcm.googleapis.com', exp: now / 1000 + 43200, sub: 'https://animalbattlestats.com' });
    const key = await crypto.subtle.importKey('raw', unpacked(open), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unpacked(signed), Buffer.from(`${head}.${claims}`)));
});

test('only the browsers’ own push services are ever called', async () => {
    const { pushAddress } = await loaded;
    for (const good of ['https://fcm.googleapis.com/fcm/send/dX1:APA91b', 'https://updates.push.services.mozilla.com/wpush/v2/gAAA', 'https://wns2-by3p.notify.windows.com/w/?token=BQY%3d', 'https://web.push.apple.com/QGuh'])
        assert.equal(pushAddress(good), good);
    for (const bad of ['http://fcm.googleapis.com/fcm/send/x', 'https://fcm.googleapis.com.example.com/x', 'https://example.com/fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x', 'https://me:you@fcm.googleapis.com/x',
        'https://notify.windows.com/x', 'https://a.b.notify.windows.com/x', 'https://localhost/x', 'https://169.254.169.254/', `https://web.push.apple.com/${'x'.repeat(1000)}`, 'web.push.apple.com', '', null, undefined, {}, 7])
        assert.equal(pushAddress(bad), null, String(bad).slice(0, 60));
});

test('a browser’s keys have to be a point on the curve and 16 bytes', async () => {
    const { pushKeys } = await loaded;
    const { p256dh, auth } = EXAMPLE.browser;
    assert.deepEqual(await pushKeys({ p256dh, auth, more: 1 }), { p256dh, auth });
    for (const bad of [undefined, null, {}, { p256dh }, { auth }, { p256dh: p256dh.replace('BCV', 'BCW'), auth }, { p256dh, auth: 'BTBZ' }, { p256dh: '%%', auth }, { p256dh: 7, auth: {} }])
        assert.equal(await pushKeys(bad || undefined), null, JSON.stringify(bad));
});
