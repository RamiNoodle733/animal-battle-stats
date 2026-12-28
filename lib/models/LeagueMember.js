'use strict';

const mongoose = require('mongoose');

// One person in one league (lib/leagues.js). _id is "<code>:<hash>", of a key that only a guest's browser has, so
// their rows in two leagues can't be told to be the same person. For a player with an account it is a random one.
// days: [[day, score, grades], …] since they joined, the first game of each day. They are never thrown away.
// rare: the same four fields for Rare Spawn, once they have played it.
const LeagueMemberSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    league: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true },
    same: { type: String, required: true }, // the name as it is compared: no two people in a league have the same
    animal: { type: String, required: true },
    at: { type: Date, required: true },
    days: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sum: { type: Number, default: 0 },
    played: { type: Number, default: 0 },
    last: { type: Number, default: -1 },
    rare: { type: new mongoose.Schema({ days: { type: [mongoose.Schema.Types.Mixed], default: [] }, sum: Number, played: Number, last: Number }, { _id: false }), default: undefined }
}, { collection: 'league_members', versionKey: false });

LeagueMemberSchema.index({ league: 1, same: 1 }, { unique: true });
LeagueMemberSchema.index({ user: 1, league: 1 }, { unique: true, partialFilterExpression: { user: { $type: 'objectId' } } });

LeagueMemberSchema.plugin(require('../active-players'));
module.exports = mongoose.models.LeagueMember || mongoose.model('LeagueMember', LeagueMemberSchema);
