const test = require('node:test');
const assert = require('node:assert/strict');

test('a crowd has as many as there are, up to thirty, and nobody stands outside or in the same spot', async () => {
    const { MOST, crowd } = await import('../astro/src/lib/crowd.js');
    for (const count of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15, 19, 20, 23, 29, 30, 31, 100, 1000000]) {
        const all = crowd(count);
        assert.equal(all.length, Math.min(count, MOST), `${count} of them`);
        for (const { x, y, late, size } of all) assert.ok([x, y, late].every((value) => value >= 0 && value <= 1) && size > 0.5 && size < 1.2, `${count}: ${x} ${y} ${late} ${size}`);
        assert.equal(new Set(all.map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`)).size, all.length, `${count}: two in one spot`);
        // The leader stands in front of everybody, about in the middle.
        const [leader, ...rest] = all;
        assert.equal(leader.y, 0);
        assert.ok(Math.abs(leader.x - 0.5) < 0.4, `${count}: the leader stands at ${leader.x}`);
        assert.ok(rest.every((one) => one.z < leader.z && one.size < leader.size));
        assert.deepEqual(crowd(count), all, 'the same every time');
    }
});
