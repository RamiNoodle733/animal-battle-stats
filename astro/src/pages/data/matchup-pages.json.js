// Every matchup that has its own page (/compare/<a>-vs-<b>), so Versus can
// share that page, whose link preview shows this exact fight, instead of the
// Versus screen's generic one.
import { MATCHUP_PAGES } from '../../lib/rank-places.js';
import { HUMAN_OPPONENTS, humanPairSlug } from '../../lib/human.js';

export function GET() {
    const slugs = [...MATCHUP_PAGES.map((pair) => pair.slug), ...HUMAN_OPPONENTS.map(humanPairSlug)];
    return new Response(JSON.stringify(slugs), { headers: { 'Content-Type': 'application/json' } });
}
