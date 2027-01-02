'use strict';

const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    _id: String,
    u: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    game: String, key: String, d: Number, at: Date, own: Boolean,
    v: mongoose.Schema.Types.Mixed
}, { collection: 'game_rounds', versionKey: false });

// The built-in _id holds the day's slot, even when two uploads arrive together.
schema.index({ u: 1, game: 1, key: 1 }, { unique: true });

module.exports = mongoose.models.GameRound || mongoose.model('GameRound', schema);
