#!/usr/bin/env node
// A build in fifteen seconds, to try a browser test before the real checks: only the pages the tests of the Japanese games open, without photos.
//   node scripts/small.mjs scripts/ja-rank.test.js scripts/quiet-guest.test.js   builds dist/ and runs those tests on it
//   BROWSER=webkit node scripts/small.mjs …                                      the same in Safari's engine
//   PAGES='^(index|games)\.astro$' node scripts/small.mjs …                      more pages, a pattern for the paths under astro/src/pages
// On Windows start it from PowerShell. The real build takes minutes and more than a gigabyte; a dist/ that isn't from here is never touched.
// Delete dist/ when you're done: the unit tests take it for the whole site.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), src = path.join(root, 'astro', 'src'), small = path.join(root, 'astro', 'small');
const dist = path.join(root, 'dist'), mark = path.join(dist, '.small'), started = Date.now();
const keep = [/^(data\/(rare\/|animals-lite\.json\.js$|animals-more)|ja\/|\[tongue\]\/rare-spawn\/|\[tongue\]\/extreme-diff\.astro$|(signup|login|404)\.astro$)/, ...(process.env.PAGES ? [new RegExp(process.env.PAGES)] : [])];
if (fs.existsSync(dist) && !fs.existsSync(mark)) throw new Error('dist/ holds a real build. It stays as it is.');
for (const old of [small, dist]) fs.rmSync(old, { recursive: true, force: true });
fs.cpSync(src, small, {
    recursive: true,
    filter: (file) => {
        const at = path.relative(path.join(src, 'pages'), file).split(path.sep).join('/');
        return at.startsWith('..') || fs.statSync(file).isDirectory() || keep.some((pattern) => pattern.test(at));
    }
});
process.chdir(root);
process.env.ASTRO_TELEMETRY_DISABLED = '1';
process.env.PUBLIC_ABS_VIP ||= 'on';
if (process.platform === 'win32') process.env.CHROME_CHANNEL ||= 'chrome'; // the Chrome that's installed here, as in the checks
try {
    const { build } = await import('astro');
    await build({ root, srcDir: './astro/small', outDir: './dist', logLevel: 'warn' });
} finally {
    fs.rmSync(small, { recursive: true, force: true });
}
fs.writeFileSync(mark, '');
console.log(`built in ${Math.round((Date.now() - started) / 1000)} s`);
const tests = process.argv.slice(2);
if (tests.length) process.exitCode = spawnSync(process.execPath, ['--no-warnings', '--test', ...tests], { cwd: root, stdio: 'inherit' }).status ?? 1;
