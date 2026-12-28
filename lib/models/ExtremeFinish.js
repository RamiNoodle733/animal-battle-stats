'use strict';

const mongoose = require('mongoose');

// Everybody who finished a day of Extreme Diff, one row a person, for eight days (lib/world.js).
// _id is "<day>:u:<account>" or "<day>:g:<hash of a token>". A guest's browser makes a new token every day, so
// nobody can be followed from one day to the next.
const ExtremeFinishSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    day: { type: Number, required: true, min: 0 },
    score: { type: Number, required: true, min: 0 },
    at: { type: Date, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    expiresAt: { type: Date, required: true }
}, { collection: 'extreme_finishes', versionKey: false });

ExtremeFinishSchema.index({ day: 1, score: -1, at: 1 });
ExtremeFinishSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

ExtremeFinishSchema.plugin(require('../active-players'));
module.exports = mongoose.models.ExtremeFinish || mongoose.model('ExtremeFinish', ExtremeFinishSchema);
