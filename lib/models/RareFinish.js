'use strict';

const mongoose = require('mongoose');

// Only the standings expire. The account keeps its own score in economy.rare.
const RareFinishSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    day: { type: Number, required: true, min: 0 },
    tongue: { type: String, required: true },
    points: { type: Number, required: true, min: 0 },
    at: { type: Date, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true }
}, { collection: 'rare_finishes', versionKey: false });

RareFinishSchema.index({ day: 1, tongue: 1, points: -1, at: 1 });
RareFinishSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.RareFinish || mongoose.model('RareFinish', RareFinishSchema);
