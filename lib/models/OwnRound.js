'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// A conditional push keeps the first score even if two tabs finish at once.
// Account names are looked up at read time. Only guests need a stored name.
const player = new Schema({
    user: Schema.Types.ObjectId, guest: String, name: String, same: String,
    animal: String, score: Number, at: Date, moved: Boolean
}, { _id: false });
const schema = new Schema({
    _id: String, user: Schema.Types.ObjectId, guest: String, name: String,
    fights: [new Schema({ slug: String, arena: String }, { _id: false })],
    players: [player], at: Date, expiresAt: Date
}, { collection: 'ownrounds', versionKey: false, bufferCommands: false });

schema.index({ user: 1, at: -1 });
schema.index({ guest: 1, at: -1 });
schema.index({ 'players.user': 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.models.OwnRound || mongoose.model('OwnRound', schema);
