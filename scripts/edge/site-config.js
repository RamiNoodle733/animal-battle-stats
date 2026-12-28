'use strict';

// The checked-in JSONC uses whole-line comments. Resolve both paths from
// edge/ before moving the upload settings to the runner's temp directory.
const fs = require('node:fs');
const path = require('node:path');
const edge = path.resolve(__dirname, '../../edge');
const source = fs.readFileSync(path.join(edge, 'wrangler.jsonc'), 'utf8');
const site = JSON.parse(source.replace(/^[ \t]*\/\/.*$/gm, ''));

function writeSiteConfig(directory, ready, alone = require('../../data/pictures.json').alone) {
    if (!ready && alone) throw new Error('Cannot release pages without the pictures Worker');
    const config = structuredClone(site);
    config.main = path.resolve(edge, config.main);
    config.assets.directory = path.resolve(edge, config.assets.directory);
    if (ready) config.services.push({ binding: 'PICTURES', service: 'abs-pictures' });
    fs.writeFileSync(path.join(directory, 'site.json'), JSON.stringify(config));
}

const mediaOrigin = site.vars.ABS_MEDIA_ORIGIN;
module.exports = { writeSiteConfig, mediaOrigin };

if (require.main === module) {
    if (process.argv.includes('--media-origin')) console.log(mediaOrigin);
    else writeSiteConfig(process.env.RUNNER_TEMP, process.argv.includes('--ready'));
}
