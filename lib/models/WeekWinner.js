'use strict';

const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    _id: Number,
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    xp: Number,
    animal: String,
    by: { type: String, enum: ['winner', 'profile'] },
    // A round already in progress can still contain the original profile choice.
    profile: String,
    at: Date
}, { versionKey: false, bufferCommands: false });

module.exports = mongoose.models.WeekWinner || mongoose.model('WeekWinner', schema);
