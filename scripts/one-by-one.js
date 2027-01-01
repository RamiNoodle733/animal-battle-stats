'use strict';

// For tests that open our pages under the real address and look at single requests. The Worker they meet doesn't know /api/together yet
// (astro/src/scripts/together.js), so from then on each request goes out by itself. Call it after the page's own routes.
module.exports = (page) => page.route('**/api/together', (route) => route.fulfill({ status: 404 }));
