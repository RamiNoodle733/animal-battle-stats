'use strict';

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// A built page with other words and another picture for chat apps. The tags it has are changed and the ones
// it lacks are added, so an app never finds two answers. The page itself stays as it was.
function withHead(html, { title, description, url, image, alt }) {
    const end = html.indexOf('</head>');
    if (end < 0) return html;
    const card = { title, description, url, image, 'image:alt': alt };
    if (!image) delete card.image; // Keep the page's own picture.
    const wanted = new Map([['description', description], ['og:image:type', 'image/jpeg'],
        ...['og', 'twitter'].flatMap((kind) => Object.entries(card).map(([key, value]) => [`${kind}:${key}`, value]))]);
    if (!image) wanted.delete('og:image:type');
    const head = html.slice(0, end)
        .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
        .replace(/<meta (?:property|name)="([\w:]+)" content="[^"]*">/g, (tag, key) => {
            if (!wanted.has(key)) return tag;
            const value = wanted.get(key);
            wanted.delete(key);
            return tag.replace(/content="[^"]*"/, () => `content="${escape(value)}"`);
        });
    wanted.delete('description');
    return head + [...wanted].map(([key, value]) => `<meta ${key.startsWith('og') ? 'property' : 'name'}="${key}" content="${escape(value)}">`).join('') + html.slice(end);
}

module.exports = { withHead };
