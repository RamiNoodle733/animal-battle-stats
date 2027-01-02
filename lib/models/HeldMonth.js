'use strict';

const mongoose = require('mongoose');

// UTC month. Only the winning account id, remaining HP and effective time.
// The rounds are the record. The default unique _id index is all we need.
const schema = new mongoose.Schema({
    _id: String,
    holders: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    version: { type: Number, required: true }
}, { collection: 'held_months', versionKey: false, minimize: false, bufferCommands: false });

module.exports = mongoose.models.HeldMonth || mongoose.model('HeldMonth', schema);
