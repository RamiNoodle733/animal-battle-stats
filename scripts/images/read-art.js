'use strict';

// A picture file as the canvas can draw it. The canvas loads an SVG made with <use> and paints nothing, without an error: that is how
// the Human's card stood empty on all 41 "human vs" previews until January 1, 2027. sharp draws those.
const fs = require('node:fs');
const sharp = require('sharp');

async function readArt(file) {
    const bytes = fs.readFileSync(file);
    return file.endsWith('.svg') && bytes.includes('<use') ? sharp(bytes, { density: 144 }).png().toBuffer() : bytes;
}

module.exports = { readArt };
