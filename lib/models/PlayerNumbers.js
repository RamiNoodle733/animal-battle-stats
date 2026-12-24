'use strict';

const mongoose = require('mongoose');

// One document, written by lib/player-numbers.js: the first 100 people who finished a day of Extreme Diff with an
// account, in that order. Somebody's number is their place in it. A deleted account leaves its place empty, so nobody
// else's number changes.
const PlayerNumbersSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    players: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] }
}, { collection: 'player_numbers', versionKey: false });

module.exports = mongoose.models.PlayerNumbers || mongoose.model('PlayerNumbers', PlayerNumbersSchema);
