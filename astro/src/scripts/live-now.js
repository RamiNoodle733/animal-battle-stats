// Our own stream is on: the header gets its link (components/LiveNow.astro), and on some pages a line stands where something else can
// wait. Whether it's on says the site (edge/live.mjs), so the line can go any minute without a new version.
const AGAIN = 3 * 60 * 1000;
const lines = document.querySelectorAll('[data-live-now]');
let timer = 0;

export async function look(said = fetch('/api/live')) {
    clearTimeout(timer);
    if (!lines.length) return;
    const { link, until } = await said.then((answer) => (answer.ok ? answer.json() : {})).catch(() => ({}));
    const on = Boolean(link) && until > Date.now();
    if (on) for (const line of lines) line.href = link;
    document.documentElement.classList.toggle('is-live-now', on);
    // A full header (a streak, a small phone) keeps what it has.
    const header = document.querySelector('.hud');
    header.classList.remove('is-full');
    header.classList.toggle('is-full', on && header.scrollWidth > header.clientWidth);
    // Nobody sees a page in the background: scripts/site.js asks again on coming back to it.
    if (on) timer = setTimeout(() => { if (!document.hidden) look(); }, Math.min(AGAIN, until - Date.now()));
}
