'use strict';

// Names for the accounts the proofs make. Letters only: a run of digits can look like a phone number, and names like that are refused.
const { randomBytes } = require('node:crypto');
const { validatePublicName } = require('../lib/moderation');

function letters(pairs) {
    if (pairs === 0) throw new RangeError('A public name cannot be empty');
    let name;
    do {
        name = randomBytes(pairs).toString('hex').replace(/./g, (c) => 'bcdfghjkmnpqrtvw'[parseInt(c, 16)]);
    } while (!validatePublicName(name, { newName: true }).valid);
    return name;
}

module.exports = { letters };
