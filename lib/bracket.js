'use strict';

// The animal bracket on the server. A browser sends which brackets somebody finished, with all 15 answers of each. Every finished one is
// worth the same, right or wrong (lib/rewards.js), so there is no score to work out or to trust.

const { brackets } = require('../data/animal-brackets.json');
const { decode } = require('../astro/src/lib/bracket.mjs');

// The keys of the brackets that exist and are filled in, each one once.
const finished = (sent) => [...new Set(sent.filter((one) => (one?.id === 'nfl' || (Number.isSafeInteger(one?.id) && brackets[one.id - 1])) && typeof one.picks === 'string' && decode(one.picks)).map(({ id }) => id))];

module.exports = { finished };
