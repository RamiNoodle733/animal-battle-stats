'use strict';

// The site's display font for pictures drawn on the server, under the name ABS.
const { GlobalFonts } = require('@napi-rs/canvas');

GlobalFonts.registerFromPath(require.resolve('@fontsource/big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff2'), 'ABS');
