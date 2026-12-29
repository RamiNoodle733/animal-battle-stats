/**
 * RankHistory Model - Stores daily rank snapshots for trend calculation
 */

const mongoose = require('mongoose');

const RankHistorySchema = new mongoose.Schema({
    // Date of the snapshot (stored as YYYY-MM-DD string for easy querying)
    date: {
        type: String,
        required: true,
        index: true // not unique: two first visits of a day may both store it, and reading takes either
    },
    
    // Array of animal rankings for that day
    rankings: [{
        animalName: String,
        rank: Number,
        powerScore: Number
    }],
    
    // Timestamp
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.models.RankHistory || mongoose.model('RankHistory', RankHistorySchema);
