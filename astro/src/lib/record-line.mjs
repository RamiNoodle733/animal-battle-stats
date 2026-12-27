import { say } from './tongue.mjs';

export function recordLine(n, total) {
    if (!n) return '';
    if (total == null) return n === 1 ? say('1 extreme diff') : say('{n} extreme diffs', { n });
    return n === 1 ? say('1 extreme diff, {total} in all', { total }) : say('{n} extreme diffs, {total} in all', { n, total });
}
