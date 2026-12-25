// "Live on YouTube now" on the site's pages while our own stream is on (docs/live-line.md), in a Cloudflare Worker of its own: the line
// comes and goes while the site stays as it is. .github/workflows/live-line.yml saves the stream as the secret STREAM.
//
//   GET /api/live   { build }, and while the stream is on { build, link, until }
const DAY = 24 * 60 * 60 * 1000;
const OURS = /^https:\/\/www\.youtube\.com\/(?:watch\?v=[\w-]+|live\/[\w-]+|@[\w.-]+\/live)$/;

// Anything that isn't a whole address and an end within a day shows no line.
export function streamNow(saved, now) {
    try {
        const { link, until } = JSON.parse(saved);
        return OURS.test(link) && until > now && until - now < DAY ? { link, until } : null;
    } catch { return null; }
}

export default {
    fetch(request, env) {
        return Response.json({ build: env.BUILD || '', ...streamNow(env.STREAM, Date.now()) }, { headers: { 'Cache-Control': 'public, max-age=60' } });
    }
};
