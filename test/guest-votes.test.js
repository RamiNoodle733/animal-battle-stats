'use strict';

// A guest's votes are kept on the device and sent after logging in (astro/src/scripts/votes.js).
const assert = require('node:assert/strict');
const { test } = require('node:test');

test('a guest’s vote leaves the device only once the server has it', async () => {
    const store = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) } });
    globalThis.window = { ABS_USER: { id: 'p1' } };
    let told = 0; // the level in a guest's header follows what waits (paintGuestLevel in site.js)
    globalThis.document = { dispatchEvent: ({ type }) => { told += Number(type === 'abs:waiting'); } };
    const { rememberVote, flushPendingVotes, pendingCount } = await import('../astro/src/scripts/votes.js');
    const orca = () => new Map([['Orca', { id: 'a1', up: 3, down: 1, mine: null }]]);
    rememberVote({ kind: 'rank', name: 'Orca', type: 'up' });
    rememberVote({ kind: 'fight', a: 'Lion', b: 'Tiger', pick: 'Tiger' });
    rememberVote({ kind: 'fight', a: 'Gorilla', b: 'Grizzly Bear', pick: 'Gorilla' });
    assert.equal(told, 3);

    let asked = 0;
    const answers = (reply) => { asked = 0; globalThis.fetch = async (url) => { asked += 1; const [status, body] = reply(String(url)); return Response.json(body, { status }); }; };
    answers(() => [429, { success: false }]);
    assert.equal(await flushPendingVotes(new Map()), 0);
    assert.equal(asked, 1, 'told to slow down, it stops asking');
    assert.equal(pendingCount(), 3, 'nothing is lost when the rankings and the votes fail');
    globalThis.fetch = async () => { throw new TypeError('offline'); };
    assert.equal(await flushPendingVotes(orca()), 0);
    assert.equal(pendingCount(), 3);

    answers((url) => (url.includes('/api/votes') ? [200, { success: true, data: { upvotes: 4, downvotes: 1, userVote: 1 } }] : [503, { success: false }]));
    assert.equal(await flushPendingVotes(orca()), 1);
    assert.equal(pendingCount(), 2, 'the one that counted is gone, the others wait');

    let first = true;
    answers(() => { const again = !first; first = false; return [200, { success: true, duplicate: again }]; });
    assert.equal(await flushPendingVotes(orca()), 1, 'a fight already called on another device is not counted twice');
    assert.equal(pendingCount(), 0);

    // A permanent rejection before the run cannot arrive late and end it.
    for (const b of ['Gone', 'A', 'B', 'C']) rememberVote({ kind: 'fight', a: 'Orca', b, pick: 'Orca' });
    const sent = [];
    globalThis.fetch = async (_, options) => {
        const { animal2 } = JSON.parse(options.body);
        sent.push(animal2);
        if (animal2 === 'Gone') return Response.json({ success: false }, { status: 400 });
        if (animal2 === 'B' && sent.length === 3) throw new Error('offline');
        return Response.json({ success: true });
    };
    assert.equal(await flushPendingVotes(null), 3);
    assert.deepEqual(sent, ['Gone', 'A', 'B', 'B', 'C']);
    assert.equal(pendingCount(), 0);
});

test('returning guests keep the latest pick per pair and per rank, even after a reload', async () => {
    const { rememberVote, pendingCount, keptPicks } = await import('../astro/src/scripts/votes.js');
    const store = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value)
    } });
    globalThis.document = { dispatchEvent() {} };
    const first = { kind: 'fight', a: 'Lion', b: 'Tiger', pick: 'Lion' };
    rememberVote(first);
    rememberVote({ kind: 'fight', a: first.b, b: first.a, pick: 'Tiger' });
    for (const type of ['up', 'down']) rememberVote({ kind: 'rank', name: 'Orca', type });
    const saved = store.get('abs-pending-votes');
    store.clear();
    assert.equal(pendingCount(), 0);
    store.set('abs-pending-votes', saved);
    assert.equal(pendingCount(), 2);
    assert.equal(keptPicks()[0].pick, 'Tiger');
    assert.equal(JSON.parse(saved)[1].type, 'down');
    assert.equal(store.get('abs-pending-votes'), saved);
});
