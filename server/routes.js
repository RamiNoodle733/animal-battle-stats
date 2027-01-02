'use strict';

// vercel.json routing, reproduced for a standalone Node host.
//
// Vercel order (with cleanUrls + trailingSlash:false): headers apply to every
// response, redirects run first, then the filesystem (static files and API
// functions), then rewrites, then the 404 page.
const OUTSIDE_EMBEDS = '/((?!embed/).*)';

function escapeRegex(text) {
    return text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function compilePattern(source) {
    if (source === OUTSIDE_EMBEDS) return { regex: new RegExp('^' + source + '$'), names: [] };
    const names = [];
    let pattern = '';
    let last = 0;
    const token = /:(\w+)(\*)?|\(\.\*\)/g;
    let match;
    while ((match = token.exec(source))) {
        pattern += escapeRegex(source.slice(last, match.index));
        if (match[0] === '(.*)') {
            names.push(String(names.length));
            pattern += '(.*)';
        } else {
            names.push(match[1]);
            pattern += match[2] ? '(.*)' : '([^/]+)';
        }
        last = token.lastIndex;
    }
    pattern += escapeRegex(source.slice(last));
    return { regex: new RegExp(`^${pattern}$`), names };
}

function matchPattern(compiled, pathname) {
    const found = compiled.regex.exec(pathname);
    if (!found) return null;
    const params = {};
    compiled.names.forEach((name, index) => { params[name] = found[index + 1]; });
    return params;
}

function fillDestination(destination, params) {
    return destination.replace(/:(\w+)\*?/g, (whole, name) => (
        Object.prototype.hasOwnProperty.call(params, name) ? params[name] : whole
    ));
}

function compileRules(rules = []) {
    return rules.map((rule) => ({ ...rule, compiled: compilePattern(rule.source) }));
}

const { OPEN } = require('../astro/src/lib/heard.mjs');
// Two addresses of one game. Pages built there stay out of Cloudflare's files (scripts/edge/prepare-assets.js), or they would answer first.
const MOVED = OPEN ? { '/never-heard-of-it': '/rare-spawn', '/rare-spawn/road': '/rare-spawn/unlimited' } : {};

function createRouter(config) {
    const redirects = compileRules(config.redirects);
    const rewrites = compileRules(config.rewrites);
    const headers = compileRules(config.headers);
    const redirect = (pathname) => {
        if (Object.hasOwn(MOVED, pathname)) return { destination: MOVED[pathname], status: 307 };
        for (const rule of redirects) {
            const params = matchPattern(rule.compiled, pathname);
            if (params) {
                return {
                    destination: fillDestination(rule.destination, params),
                    status: rule.statusCode || (rule.permanent === false ? 307 : 308)
                };
            }
        }
        return null;
    };

    return {
        headersFor(pathname) {
            const result = [];
            for (const rule of headers) {
                if (matchPattern(rule.compiled, pathname)) result.push(...rule.headers);
            }
            return result;
        },
        redirectFor(pathname) {
            // An address typed off a video may come with capital letters. No page of ours has any.
            return redirect(pathname) || (/[A-Z]/.test(pathname) ? redirect(pathname.toLowerCase()) : null);
        },
        rewriteFor(pathname) {
            for (const rule of rewrites) {
                // `/api/:path* -> /api/:path*` is Vercel's way of saying "functions win";
                // the server already tried functions, so an identity rewrite is a miss.
                if (rule.source === rule.destination) continue;
                const params = matchPattern(rule.compiled, pathname);
                if (params) return fillDestination(rule.destination, params);
            }
            return null;
        }
    };
}

module.exports = { createRouter, compilePattern, matchPattern, fillDestination, MOVED, OUTSIDE_EMBEDS };
