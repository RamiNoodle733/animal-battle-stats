'use strict';

const mongoose = require('mongoose');

// Numeric keys let a single dotted $inc create all seven slots even on the first finish.
// No link back to individual results, and no expiry.
const ExtremeCrowdSchema = new mongoose.Schema({
    _id: Number,
    n: Number,
    x: { type: Map, of: Number },
    p: { type: Map, of: { type: Map, of: Number } }
}, { collection: 'extreme_crowds', versionKey: false, minimize: false });

module.exports = mongoose.models.ExtremeCrowd || mongoose.model('ExtremeCrowd', ExtremeCrowdSchema);
