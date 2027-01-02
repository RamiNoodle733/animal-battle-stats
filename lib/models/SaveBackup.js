'use strict';

// A player's level, BattlePoints, cards and streak exactly as they were just before Extreme Diff first paid
// them, written in the same transaction (lib/rewards.js), so that first change can be undone. One for each
// player, under the player's own id. Deleting the account deletes it (lib/account-deletion.js).

const mongoose = require('mongoose');

const SaveBackupSchema = new mongoose.Schema({
    level: Number,
    xp: Number,
    lifetimeXp: Number,
    prestige: Number,
    prestigeFrom: Number,
    battlePoints: Number,
    economy: mongoose.Schema.Types.Mixed,
    takenAt: { type: Date, required: true }
}, { collection: 'savebackups', minimize: false });

module.exports = mongoose.models.SaveBackup || mongoose.model('SaveBackup', SaveBackupSchema);
