// What search engines read about /games-like-krillion and /games-like-krillion/unlimited: the list, the questions, the way there.
import { SITE, absoluteUrl } from './site.js';

// our own two, on top of every list
export const OURS = [{ name: 'Rare Spawn', url: absoluteUrl('/rare-spawn') }, { name: 'Extreme Diff', url: absoluteUrl('/extreme-diff') }];

export const dataOf = ({ heading, path, games, questions, above = [] }) => [
    {
        '@type': 'ItemList',
        name: heading,
        numberOfItems: games.length + OURS.length,
        itemListElement: [...OURS, ...games].map(({ name, url }, index) => ({ '@type': 'ListItem', position: index + 1, name, url }))
    },
    { '@type': 'FAQPage', mainEntity: questions.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    {
        '@type': 'BreadcrumbList',
        itemListElement: [['Home', `${SITE.url}/`], ...above, [heading, absoluteUrl(path)]].map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item }))
    }
];
