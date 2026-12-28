// Which language You vs. your chat, a viewer's phone and the seven fights of the day speak, and the list to choose another
// one from. The words are data/tongues/<language>.json, a file of their own for each, so an English page loads none of them.
import { TONGUES, tongueFor, tongue, speak, speaks, say, localName } from '../lib/tongue.mjs';

const KEPT = 'abs:tongue';
const FILES = import.meta.glob('../../../data/tongues/??.json');
const LETTERS = { pl: () => import('./tongue-pl.js'), ru: () => import('./tongue-ru.js') }; // the others have all of theirs already
const kept = () => { try { return localStorage.getItem(KEPT); } catch { return ''; } };
const keep = (code) => { try { localStorage.setItem(KEPT, code); } catch { /* storage is blocked, so it lasts as long as this page */ } };

// /vs-chat?lang=de, what was chosen here before, or the browser's own language. Null is English. In another one it gives
// back what reads the chat and searches the animals: (roster) => ({ find, lookUp }). `more`: files with a page's own lines
// and jokes, which come back as `jokes`. A page like that stays English in a language it has no file for.
export async function learn(more = {}, supplement = {}) {
    const asked = String(new URLSearchParams(location.search).get('lang') || '').toLowerCase().split('-')[0];
    if (Object.hasOwn(TONGUES, asked)) keep(asked); // the next page may come without it
    const code = tongueFor(asked, kept(), navigator.languages || navigator.language);
    const load = FILES[`../../../data/tongues/${code}.json`];
    const own = Object.entries(more).find(([path]) => path.endsWith(`/${code}.json`))?.[1];
    if (code === 'en' || !load || (!own && Object.keys(more).length)) return null;
    try {
        const extra = Object.entries(supplement).find(([path]) => path.endsWith('/' + code + '.json'))?.[1];
        const [{ default: file }, { makeTongue }, page, added] = await Promise.all([load(), import('../lib/tongue-finder.mjs'), own?.(), extra?.()]);
        const { lines = {}, jokes = null } = page?.default || {};
        speak(code, { ...file, lines: { ...file.lines, ...lines, ...added?.default.lines } });
        LETTERS[code]?.().catch(() => { /* the phone's own letters do */ });
        return Object.assign((roster) => makeTongue(roster, file, code), { jokes });
    } catch { return null; } // no connection: English works without a file
}

// What stands in the page itself. A line is looked up by its English words, and `{n}` is a number in it.
const lineOf = (node) => node.innerHTML.replace(/<(\w+)[^>]*>/g, '<$1>').replace(/\s+/g, ' ').trim();
// The words change and the tags around them stay: the first <a> of the new line is the first <a> of the old one.
function reword(node, line) {
    const tags = node.innerHTML.match(/<\w+[^>]*>/g) || [];
    node.innerHTML = line.replace(/<\w+>/g, (bare) => {
        const at = tags.findIndex((tag) => tag.replace(/^<(\w+)[^>]*>$/, '<$1>') === bare);
        return at < 0 ? bare : tags.splice(at, 1)[0];
    });
}
export function translate(root) {
    if (tongue() === 'en') return;
    root.lang = tongue();
    root.translate = false; // or the browser offers to translate what already is
    for (const name of ['placeholder', 'title', 'aria-label']) {
        for (const node of [root, ...root.querySelectorAll(`[${name}]`)]) if (speaks(node.getAttribute(name))) node.setAttribute(name, say(node.getAttribute(name)));
    }
    const walk = (node) => {
        for (const child of node.children) {
            if (child.matches('script, style, svg, picture, details')) continue;
            const line = lineOf(child);
            const [number] = line.match(/\d+/) || [];
            if (speaks(line)) reword(child, say(line));
            else if (number && speaks(line.replace(number, '{n}'))) reword(child, say(line.replace(number, '{n}'), { n: number }));
            else if (localName(line)) child.textContent = localName(line);
            else walk(child);
        }
    };
    walk(root);
}

// The list of languages. It writes itself when it is opened (components/Tongues.astro).
export function chooser(root, learned) {
    const list = root.querySelector('[data-tongues]');
    learned.then((reader) => {
        const name = TONGUES[tongue()];
        root.querySelector('[data-tongue] summary').textContent = name;
        root.querySelector('[data-wrong]').hidden = !reader;
        root.querySelector('[data-wrong] a').search = `?subject=${encodeURIComponent(`Animal Battle Stats: ${name}`)}`;
    });
    list.parentNode.addEventListener('toggle', () => {
        if (list.children.length) return;
        for (const [code, name] of Object.entries(TONGUES)) {
            const button = Object.assign(document.createElement('button'), { type: 'button', className: 'xd-link', lang: code, textContent: name });
            if (code === tongue()) button.setAttribute('aria-current', 'true');
            button.addEventListener('click', () => {
                keep(code);
                const url = new URL(location.href);
                if (url.hash) url.searchParams.set('lang', code); // a streamer's own link is English unless it says otherwise
                else url.searchParams.delete('lang');
                history.replaceState(null, '', url);
                location.reload();
            });
            list.append(button);
        }
    });
}
