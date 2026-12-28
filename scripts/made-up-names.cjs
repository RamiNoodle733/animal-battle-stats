'use strict';

// Names for the accounts the proofs make. Letters only: a run of digits can look like a phone number, and names like that are refused.
const { randomBytes } = require('node:crypto');

const letters = (pairs) => randomBytes(pairs).toString('hex').replace(/./g, (c) => 'bcdfghjkmnpqrtvw'[parseInt(c, 16)]);

module.exports = { letters };
