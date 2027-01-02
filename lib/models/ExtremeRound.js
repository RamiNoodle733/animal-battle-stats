'use strict';

const mongoose = require('mongoose');
const { panicField } = require('../extreme-pay.mjs');

const schema = new mongoose.Schema({
    _id: String,
    u: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
    animal: String,
    d: Number, r: Number, p: [String], o: [String], g: String, h: [Number], s: Number,
    z: { type: Number, set: value => panicField(value).z },
    x: { type: Number, min: 0, max: 7, required: true },
    slot: { type: Number, min: 0, max: 300, required: true }
}, { collection: 'extreme_rounds', versionKey: false });

// Slot zero is the daily game. Two simultaneous batches cannot both take the last extra slot.
schema.index({ u: 1, d: 1, slot: 1 }, { unique: true });
schema.index({ d: 1, x: 1, u: 1 });
// An extra can arrive after its game day. Read just this month's close saves.
schema.index({ at: 1 }, { partialFilterExpression: { x: { $gt: 0 }, r: { $gte: 0 } } });

module.exports = mongoose.models.ExtremeRound || mongoose.model('ExtremeRound', schema);
