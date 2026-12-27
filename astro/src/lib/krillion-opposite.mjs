// The four other games on /games-like-krillion/opposite. Checked December 27, 2026.
import { OTHERS } from './krillion-list.mjs';

const game = (name) => OTHERS.find((one) => one.name === name);
export const CHECKED = '2026-12-27';
export const KINDS = [
    {
        heading: 'Common answers win',
        games: [
            { ...game('Crowdict'), text: 'It was called Noillirk until December 2026. That’s Krillion spelled backwards. Ten questions a day, 30 seconds each, free without an account. In Crowd mode the most common answer scores highest. In Rare mode the rarest does.' },
            { name: 'Hivemind', url: 'https://playpindrop.app/opposite-of-krillion', animal: 'arctic-fox', text: 'Five geography questions a day on a world map, with no clock. In rounds 1 to 4 you score by how many of today’s players picked the same country. In round 5 the rarest answer wins.' },
            game('Wonderhop')
        ]
    },
    { heading: 'The other way to play in reverse', games: [game('Unkrillion')] }
];
export const questions = [
    { q: 'What is the opposite of Krillion called?', a: 'Crowdict used to be called Noillirk. It isn’t made by Krillion.' },
    { q: 'Is there one without a daily limit?', a: 'Yes. Our game, Common Spawn, lets you play as many rounds as you like. Crowdict also has an unlimited mode.', link: { href: 'https://crowdict.com/unlimited', text: 'Crowdict Unlimited' } },
    { q: 'What does reverse Krillion mean?', a: 'It can mean the most common answer wins. It can also mean you get the answer and write the question, as in Unkrillion.' },
    { q: 'How are the animals ranked in Common Spawn?', a: 'Ranked by how often English books use the name and how often its Wikipedia page is looked up. What a board is best known for comes first.' }
];
