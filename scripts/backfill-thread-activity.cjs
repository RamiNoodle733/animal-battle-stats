'use strict';

// Run once with MONGODB_URI set. It is safe to interrupt and run again.
const mongoose = require('mongoose');
const { refresh } = require('../lib/threads');

async function backfill(Model) {
    const roots = Model.find({ parentId: null, lastActivityAt: { $exists: false } }).select('_id').lean().cursor();
    for await (const root of roots) await refresh(Model, root._id, true);
}

async function main() {
    await require('../lib/mongodb').connectToDatabase();
    for (const Model of [require('../lib/models/Comment'), require('../lib/models/ChatMessage')]) {
        await backfill(Model);
    }
}
if (require.main === module) main().catch(() => {
    console.error('Backfill could not finish. Run it again.');
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());

module.exports = { backfill };
