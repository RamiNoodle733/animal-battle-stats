// For .github/workflows/live-line.yml. Without an argument: what to save for the stream in LINK that ends at ENDS (in seconds), or {} for
// none; an address or an end that no page would show is refused here. With the site's answer: whether it already says the same.
import { streamNow } from '../../edge/live.mjs';

const link = (process.env.LINK || '').trim();
const saved = link ? JSON.stringify({ link, until: Number(process.env.ENDS) * 1000 }) : '{}';
if (link && !streamNow(saved, Date.now())) {
    console.error(`No page would show this: ${saved}. It has to be a stream on https://www.youtube.com/ that ends later today.`);
    process.exit(2);
}
const answer = process.argv[2];
if (answer === undefined) console.log(saved);
else {
    let said = null;
    try { said = JSON.parse(answer).link || ''; } catch { /* no answer yet */ }
    process.exit(said === link ? 0 : 1);
}
