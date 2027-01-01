// A page's English words in another language, while it is built. Nobody sees the English ones first, and a link's picture of the
// page says the same as the page. The lines are the ones scripts/tongue.js puts there itself (data/tongues/…); it then finds
// nothing left to do. `names`: an animal's English name -> its name in that language.
const plain = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escaped = { "'": "(?:'|&#39;|&#x27;)", '"': '(?:"|&#34;|&quot;)', '&': '(?:&amp;|&#38;|&)' };
const TAG = /<(\w+)>/g;

// What the built page may have for this line: tags with their classes, any space between two words, a number for each {gap}.
function source(line) {
    return line.split(/(<\/?\w+>|\{\w+\}|\s+|['"&])/).map((part) => {
        if (!part) return '';
        if (/^\{\w+\}$/.test(part)) return '(\\d+)';
        if (/^\s+$/.test(part)) return '\\s+';
        if (/^<\w+>$/.test(part)) return `(${part.slice(0, -1)}(?:\\s[^<>]*)?>)${part === '<br>' ? '\\s*' : ''}`;
        return escaped[part] || plain(part);
    }).join('');
}
const order = (line) => line.match(/<\w+>|\{\w+\}/g) || [];

export function inTongue(html, lines, names = {}) {
    const said = [...Object.entries(names), ...Object.entries(lines)];
    // Scripts, styles and the list of languages stay as they are.
    return html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<details[\s\S]*?<\/details>)/).map((piece, index) => {
        if (index % 2) return piece;
        const text = piece.replace(/<[^<>]*>/g, ' ').replace(/&#39;|&#x27;/g, "'").replace(/&#34;|&quot;/g, '"').replace(/&amp;|&#38;/g, '&').replace(/\s+/g, ' ');
        for (const [line, local] of said) {
            // Most of some 700 lines aren't on the page at all.
            const first = line.split(/<[^>]*>|\{\w+\}/).sort((a, b) => b.length - a.length)[0].trim().replace(/\s+/g, ' ');
            const there = first.length > 1 && text.includes(first);
            if (there) {
                const marks = order(line);
                piece = piece.replace(new RegExp(`(<(\\w+)(?:\\s[^<>]*)?>\\s*)${source(line)}(\\s*</\\2>)`, 'g'), (whole, open, name, ...rest) => {
                    const found = rest.slice(0, marks.length), close = rest[marks.length], left = marks.map((mark, at) => [mark, found[at]]);
                    const take = (mark) => { const at = left.findIndex(([one]) => one === mark); return at < 0 ? mark : left.splice(at, 1)[0][1]; };
                    return open + local.replace(TAG, (tag) => take(tag)).replace(/\{\w+\}/g, (gap) => take(gap)) + close;
                });
            }
            if (there || !/[<{]/.test(line)) piece = piece.replace(new RegExp(`((?:placeholder|title|aria-label|alt)=")${source(line)}(")`, 'g'), (whole, open, ...rest) => (/[<{]/.test(line) ? whole : open + local.replace(/"/g, '&quot;') + rest[0]));
        }
        return piece;
    }).join('');
}
