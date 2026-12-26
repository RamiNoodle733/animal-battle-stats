'use strict';

const mongoose = require('mongoose');

// A group of friends who play Extreme Diff in one table (lib/leagues.js). _id is the code in its link, and `by` the
// short id of the member who started it. Its people are in league_members.
const LeagueSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    name: { type: String, required: true },
    by: { type: String, required: true },
    at: { type: Date, required: true }
}, { collection: 'leagues', versionKey: false });

module.exports = mongoose.models.League || mongoose.model('League', LeagueSchema);
