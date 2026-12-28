'use strict';

const mongoose = require('mongoose');

// The built-in unique _id is the week number and account id. No addresses or names.
const schema = new mongoose.Schema({
    _id: String,
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    week: Number,
    claimedAt: { type: Date, expires: 60 * 86400 },
    attempts: Number,
    state: { type: String, enum: ['claimed', 'sent', 'failed'] }
}, { collection: 'sundaymail', versionKey: false });

module.exports = mongoose.models.SundayMail || mongoose.model('SundayMail', schema);
