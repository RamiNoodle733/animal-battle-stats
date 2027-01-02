'use strict';

const mongoose = require('mongoose');

// Numeric calendar days (UTC YYYYMMDD). Mongo's independent row key is never shown.
const schema = new mongoose.Schema({
    joined: Number, left: Number, method: Number, level: Number, prestige: Number, rounds: Number, days: Number
}, { collection: 'account_tallies', versionKey: false, strict: 'throw' });
module.exports = mongoose.models.AccountTally || mongoose.model('AccountTally', schema);
