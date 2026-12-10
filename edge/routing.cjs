'use strict';

// The edge script follows the same vercel.json rules, through the same matcher,
// as the standalone Node host (server/standalone.js). One file holds the rules.

const { createRouter } = require('../server/routes');
const vercelConfig = require('../vercel.json');

module.exports = createRouter(vercelConfig);
