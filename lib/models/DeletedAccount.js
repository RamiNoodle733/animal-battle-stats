'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// Raw BSON snapshots, including sign-in hashes. Never serialize this model to a client.
const schema = new Schema({
    _id: Schema.Types.ObjectId,
    user: { type: Schema.Types.Mixed, required: true },
    xp: [Schema.Types.Mixed],
    rewards: [Schema.Types.Mixed],
    finishes: [Schema.Types.Mixed],
    rounds: [Schema.Types.Mixed],
    held: [Schema.Types.Mixed],
    games: [Schema.Types.Mixed],
    tonRuns: [Schema.Types.Mixed],
    by: { type: String, enum: ['person', 'staff'], required: true },
    deletedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    tallyId: { type: Schema.Types.ObjectId, required: true },
    operation: String,
    operationAt: Date
}, { collection: 'deleted_accounts', versionKey: false });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.DeletedAccount || mongoose.model('DeletedAccount', schema);
