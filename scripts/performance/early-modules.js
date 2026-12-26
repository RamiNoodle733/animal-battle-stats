'use strict';

// A page's script asks for the files it needs only once it is there itself, so on a slow phone they come a whole round
// later. This names them in the page's head, and all of them come at the same time.
// Only for the games: there nothing happens until the last of these files has arrived.
const GAMES = /^(?:[a-z]{2}\/)?(?:extreme-diff|(?:mystery-fighter|rare-spawn)(?:\/unlimited)?|guess-the-animal(?:\/[a-z-]+)?|dont-wake-the-lion)\.html$/;

// The files a built module asks for at once ("import(…)" is asked for later, or never).
const importsOf = (code) => [...code.matchAll(/(?:^|[;}\s])(?:import|export)(?:[^"'()]*?\bfrom)?\s*["']\.\/([\w.-]+\.js)["']/g)].map(([, file]) => file);

// html: the built page. read(file): the words of /_astro/<file>.
function earlyModules(html, read) {
    const scripts = [...html.matchAll(/<script type="module" src="\/_astro\/([\w.-]+\.js)"/g)].map(([, file]) => file);
    const needed = new Set();
    const follow = (file) => {
        for (const next of importsOf(read(file))) {
            if (needed.has(next) || scripts.includes(next)) continue;
            needed.add(next);
            follow(next);
        }
    };
    scripts.forEach(follow);
    if (!needed.size) return html;
    return html.replace('</head>', `${[...needed].map((file) => `<link rel="modulepreload" href="/_astro/${file}">`).join('')}</head>`);
}

module.exports = { GAMES, earlyModules, importsOf };
