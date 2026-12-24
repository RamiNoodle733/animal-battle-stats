'use strict';

// The site's own server for browser tests without a database: it serves the pages, and every question to the API gets a no.
// Those tests answer such questions in the browser already, but a page that Chrome opens ahead of time asks past them.
const { handle } = require('../server/standalone');

module.exports = (req, res) => {
    if (!req.url.startsWith('/api/')) return handle(req, res);
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end('{"success":false}');
};
