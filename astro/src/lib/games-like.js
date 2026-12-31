// What search engines read about /games-like-krillion and /games-like-krillion/unlimited: the list, the questions, the way there.
import { SITE, absoluteUrl } from './site.js';
import { TITLE } from './heard.mjs';

// Only Rare Spawn belongs on the unlimited list.
const DIFF = { name: 'Extreme Diff', url: absoluteUrl('/extreme-diff') };
export const OURS = [{ name: TITLE, url: absoluteUrl('/rare-spawn') }, DIFF];
export const UNLIMITED = [{ name: TITLE + ' Unlimited', url: absoluteUrl('/rare-spawn/unlimited') }];

export const dataOf = ({ heading, path, games, questions, above = [], endless = false, ours = endless ? UNLIMITED : OURS }) => [
    {
        '@type': 'ItemList',
        name: heading,
        numberOfItems: games.length + ours.length,
        itemListElement: [...ours, ...games].map(({ name, url }, index) => ({ '@type': 'ListItem', position: index + 1, name, url }))
    },
    { '@type': 'FAQPage', mainEntity: questions.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    {
        '@type': 'BreadcrumbList',
        itemListElement: [['Home', `${SITE.url}/`], ...above, [heading, absoluteUrl(path)]].map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item }))
    }
];
