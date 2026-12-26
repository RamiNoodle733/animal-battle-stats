'use strict';

// The day each research report last changed, read from git history. Animal pages
// print it ("Researched 2026-09-27") and the sitemap uses it as the page's date.
//
// A shallow clone cannot answer this. Its oldest commit has no parent, so git
// lists every file under it, and every animal would get that commit's day: a
// deploy from a one-commit clone stamped all 346 animal pages with the deploy
// day (December 2026). So a shallow clone, like a machine without git, returns
// nothing, and the import keeps the date already recorded for an unchanged file.

const { execFileSync } = require('child_process');
const path = require('path');

const RESEARCH_DIR = 'animal-research-for-update/animals';

function git(root) {
    return (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}

// Reads `git log --format=@@%cI --name-only`: newest commit first, so the first
// date seen for a file is its latest. Keys are the report's name without ".md".
function parseCommitDates(log) {
    const dates = new Map();
    let current = null;
    for (const line of String(log || '').split('\n')) {
        if (line.startsWith('@@')) {
            current = line.slice(2, 12);
        } else if (line.trim() && current) {
            const slug = path.basename(line.trim(), '.md');
            if (!dates.has(slug)) dates.set(slug, current);
        }
    }
    return dates;
}

// Map of report name to "YYYY-MM-DD". Empty when history is not available.
function researchCommitDates(root, run = git(root)) {
    try {
        if (run(['rev-parse', '--is-shallow-repository']).trim() !== 'false') return new Map();
        return parseCommitDates(run(['log', '--format=@@%cI', '--name-only', '--', RESEARCH_DIR]));
    } catch {
        // No git, or not a repository: handled by the caller.
        return new Map();
    }
}

module.exports = { parseCommitDates, researchCommitDates };
