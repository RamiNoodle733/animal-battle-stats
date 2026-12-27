// Lets plain Node load the site's own build files: a JSON file counts as a module, and the picture list comes from the cache (run
// scripts/build-variants.js first). node --import ./scripts/json-hook.mjs scripts/build-letters.mjs
import { registerHooks } from 'node:module'; import fs from 'node:fs';
registerHooks({
    resolve(name, context, next) { return name.includes('.cache/image-variants') ? { url: new URL('../.cache/image-variants/manifest.json', import.meta.url).href, shortCircuit: true } : next(name, context); },
    load(url, context, next) { return url.endsWith('.json') ? { format: 'module', shortCircuit: true, source: `export default ${fs.readFileSync(new URL(url), 'utf8')}` } : next(url, context); }
});
