'use strict';

// A finished tournament is somebody's record and stays until they delete their account. Until December 24, 2026 the
// database threw every tournament away by itself, a finished one after eight days. This swaps that rule, once, for the
// one in the model, which only sees tournaments nobody has finished. It never touches a document.
// The new rule keeps the old one's name, so an older version of the site can't bring the old one back.
const TournamentSubmission = require('./models/TournamentSubmission');

let state = 'waiting';

async function keepFinishedTournaments() {
    state = 'failed';
    const { collection } = TournamentSubmission;
    const indexes = await collection.indexes().catch((error) => {
        if (error?.code === 26) return []; // no tournament was ever played here
        throw error;
    });
    const old = indexes.find(({ key, expireAfterSeconds, partialFilterExpression }) => key.expiresAt && expireAfterSeconds !== undefined && partialFilterExpression?.status !== 'active');
    if (old) await collection.dropIndex(old.name);
    await TournamentSubmission.createIndexes();
    state = 'kept';
    return old ? 'the old rule is gone' : 'already so';
}

module.exports = { keepFinishedTournaments, finishedTournaments: () => state };
