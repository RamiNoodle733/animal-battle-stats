'use strict';

// The World Stats answer on a real and empty local database: right sums from one reading, kept over a restart, cut for a shorter range.
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?replicaSet=[\w-]+)?$/.test(uri)) {
    console.error('Give a local database ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI ||= uri;
process.env.JWT_SECRET ||= 'only-for-this-proof-and-long-enough-for-hmac';
// A new answer also looks up a few unknown places on the internet. Not here.
require('../lib/geolocation-repair').repairGeolocationBatch = async () => {};
const { buildGlobe, globeBody, globeCache, globeFor, globeStore } = require('../api/community')._test;
const Activity = require('../lib/models/SiteActivity');
const Setting = require('../lib/models/SiteSetting');
const DAY = 86400000;

async function proof() {
    await mongoose.connect(uri, { monitorCommands: true });
    let reads = 0;
    mongoose.connection.getClient().on('commandStarted', ({ command, commandName }) => {
        if (['find', 'aggregate'].includes(commandName) && command[commandName] === Activity.collection.name) reads++;
    });
    assert.equal(await Activity.collection.countDocuments() + await Setting.collection.countDocuments(), 0, 'the database must be empty');
    const now = Date.now();
    // Three people on each of 40 days, two pages each, and one row that ends and so never counts.
    const rows = [];
    for (let day = 0; day < 40; day++) for (let who = 0; who < 3; who++) for (let page = 1; page <= 2; page++) {
        rows.push({ source: 'site', eventType: 'site_visit', occurredAt: new Date(now - day * DAY - 60000), page: page === 1 ? '/' : '/rankings',
            visitorHash: 'v' + who, locationKey: 'springfield|illinois|us', city: 'Springfield', region: 'Illinois', country: 'US',
            coordinates: { lat: 39.8, lng: -89.6, source: 'city' }, metadata: { pages: page } });
    }
    await Activity.collection.insertMany([...rows, { ...rows[0], _id: new mongoose.Types.ObjectId(), expiresAt: new Date(now + DAY) }]);

    reads = 0;
    const first = await globeBody('proof', buildGlobe, DAY, globeStore);
    assert.deepEqual(first.data.summary, { totalEvents: 240, totalVisits: 120, pageViews: 240, uniqueVisitors: 3 });
    assert.deepEqual(first.data.windows, { last24h: 6, last7d: 42, last30d: 180 });
    assert.equal(first.data.trend.length, 40);
    assert.ok(first.data.trend.every(row => row.events === 6 && row.visits === 3 && row.cohortSize === 3));
    assert.equal(reads, 2, 'the log is read once for the sums and once for the visitors');

    // A restarted server: nothing in memory, the row in the database, no reading.
    for (let i = 0; i < 50 && !await Setting.collection.countDocuments({ _id: 'globe' }); i++) await new Promise(done => setTimeout(done, 50));
    globeCache.clear();
    const again = await globeBody('proof', buildGlobe, DAY, globeStore);
    assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(first)));
    assert.equal(reads, 2, 'a restart reads nothing again');
    const short = globeFor(again, '14d');
    assert.equal(short.data.trendRange, '14d');
    assert.equal(short.data.trend.length, 15);
    assert.equal(again.data.trend.length, 40);
    console.log('World Stats: right from one reading, kept over a restart, cut without a new one');
}

proof().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
    await Activity.collection.drop().catch(() => {});
    await Setting.collection.drop().catch(() => {});
    await mongoose.disconnect();
});
