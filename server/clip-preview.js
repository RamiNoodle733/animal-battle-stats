'use strict';

const { clips, pack } = require('../astro/src/scripts/clip-quiz/questions.json');
const site = 'https://animalbattlestats.com';
const cardPath = n => '/clip-quiz/cards/v1/' + n + '.jpg';
const escape = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Mirror play.js's query aliases. Only an approved number and the public
// prompt may enter the head. Some of the later pack fields are answers.
function clipPreview(html, params) {
    const matches = params.getAll('clip');
    if (matches.length !== 1) return html;
    const key = matches[0].toLowerCase();
    const clip = clips.find(({ n, id }) => [n, String(+n), id, 'quiz-' + id].includes(key));
    const end = html.indexOf('</head>');
    if (!clip || end < 0) return html;

    const [mode, first, last, hint] = pack[clip.id];
    const question = first + ' ' + last;
    const title = question + ' · Animal Battle Stats';
    const duel = clip.id === 'squid' ? ' Giant squid vs colossal squid.' : '';
    const description = hint + duel + ' Play clip ' + clip.n + ' without signing in.';
    const url = site + '/clip-quiz?clip=' + clip.n;
    const image = site + cardPath(clip.n);
    const alt = mode + ' · ' + question + duel;
    const content = { title, description, image };
    const head = html.slice(0, end)
        .replace(/<title>[^<]*<\/title>/, () => '<title>' + escape(title) + '</title>')
        .replace(/<meta (?:property|name)="(?:og:|twitter:)?(\w+)" content="[^"]*">/g,
            (tag, name) => Object.hasOwn(content, name) ? tag.replace(/content="[^"]*"/, () => 'content="' + escape(content[name]) + '"') : tag);
    const tags = (attr, prefix, values) => Object.entries(values)
        .map(([name, value]) => '<meta ' + attr + '="' + prefix + ':' + name + '" content="' + escape(value) + '">').join('');
    return head + tags('property', 'og', { url, 'image:alt': alt, 'image:type': 'image/jpeg' })
        + tags('name', 'twitter', { url, title, description, 'image:alt': alt }) + html.slice(end);
}

module.exports = { cardPath, clipPreview };
