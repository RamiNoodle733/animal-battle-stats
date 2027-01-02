'use strict';

const mongoose = require('mongoose');

// What everybody said on /animals-i-could-beat-in-a-fight, one document a list ("list:1"), written by lib/beat.js: how many finished it, and
// how many of them said they'd beat each of its 20 animals. Only these sums are kept, never who said what.
const BeatCountSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    n: { type: Number, default: 0 },
    yes: { type: Map, of: Number, default: {} }
}, { collection: 'beat_counts', versionKey: false });

module.exports = mongoose.models.BeatCount || mongoose.model('BeatCount', BeatCountSchema);
