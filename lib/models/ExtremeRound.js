'use strict';

const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    _id: String,
    u: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
    d: Number, r: Number, p: [String], o: [String], g: String, h: [Number], s: Number,
    x: { type: Number, min: 0, max: 7, required: true },
    slot: { type: Number, min: 0, max: 300, required: true }
}, { collection: 'extreme_rounds', versionKey: false });

// Slot zero is the daily game. Two simultaneous batches cannot both take the last extra slot.
schema.index({ u: 1, d: 1, slot: 1 }, { unique: true });
schema.index({ d: 1, x: 1, u: 1 });

schema.plugin(require('../active-players'));
module.exports = mongoose.models.ExtremeRound || mongoose.model('ExtremeRound', schema);
