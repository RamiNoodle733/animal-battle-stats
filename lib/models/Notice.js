'use strict';

const mongoose = require('mongoose');
const id = mongoose.Schema.Types.ObjectId;

// A deterministic private key makes retries safe, including concurrent reward claims.
const schema = new mongoose.Schema({
    _id: String,
    to: { type: id, required: true },
    kind: { type: String, enum: ['reply', 'agree', 'passed', 'guess', 'report', 'round', 'winner', 'dare', 'held'], required: true },
    slug: String,
    hp: Number,
    animals: { type: [String], default: undefined },
    score: Number,
    gameDay: Number,
    from: id,
    post: id,
    count: Number,
    href: String,
    inThread: Boolean,
    week: Number,
    createdAt: Date,
    seenAt: Date
}, { versionKey: false, bufferCommands: false });

schema.index({ to: 1, createdAt: -1, _id: -1 });
schema.index({ to: 1, seenAt: 1 });
schema.index({ post: 1 }, { sparse: true });
schema.index({ from: 1 }, { sparse: true });

module.exports = mongoose.models.Notice || mongoose.model('Notice', schema);
