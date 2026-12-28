'use strict';

const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    _id: String,
    u: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    d: Number, r: String, p: [String], n: Number, left: Number,
    at: { type: Date, required: true },
    slot: { type: Number, min: 0, max: 60, required: true }
}, { collection: 'ton_runs', versionKey: false });

schema.index({ u: 1, d: 1, slot: 1 }, { unique: true });
schema.index({ d: 1, slot: 1, n: -1, left: -1, at: 1, _id: 1 });
schema.plugin(require('../active-players'));
module.exports = mongoose.models.TonRun || mongoose.model('TonRun', schema);
