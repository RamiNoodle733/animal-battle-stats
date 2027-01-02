import { MAX_SCORE, pointsFor } from './extreme-diff.mjs';
import { TITLE } from './heard.mjs';
import roster from '../../../animal_stats.json';
import more from '../../../data/more-animals.json';
import { availableOn, MORE_SINCE } from '../../../lib/extreme-roster.mjs';

// Everybody who can be sent: the animals with a page of their own, and the others (lib/extreme-roster.mjs).
export const ANIMALS = roster.length + more.length;
// The page can ship before the new answers open in the visitor's time zone.
const latest = Math.max(MORE_SINCE, ...more.map(a => a.since || MORE_SINCE));
const counts = Array.from({ length: latest }, (_, day) => roster.length + availableOn(more, day).length).join(' ');

// The rules in words, under the opening screen. What it says about Krillion is on krillion.io's front page (read
// Dec 23, 2026): seven prompts a day, 25 seconds each, the same for everyone, and rare answers score more.
export const questions = [
    { q: 'How is a fight scored?', a: `By how close it was. If your animal wins with 1 HP left, that’s 100 points. With 40 HP left it’s ${pointsFor(40)}, and with 90 left it’s ${pointsFor(90)}. Losing or drawing scores nothing. A perfect day is ${MAX_SCORE}.` },
    { q: 'Which animals can I send?', counts, a: `Any of ${ANIMALS}, from the ant to the blue whale. Each one once a day, and it has to suit the arena: a whale can’t fight on land.` },
    { q: 'When do the new fights come?', a: 'Everybody gets the same seven new ones, every day at midnight, your time.', local: true },
    { q: 'Is it free?', a: 'Yes. The seven fights are free every day, and you don’t need an account. A free account keeps your streak, XP and BattlePoints on every device.' },
    // People look for "animal wordle" more than for any other animal game (Google Trends, United States, 2026).
    { q: 'Is it an animal Wordle?', onlyHere: true, a: 'It works like one: new every day, the same for everybody, and you can send your result without giving anything away. But there’s no secret word. A lot of animals win each fight, and the one that barely makes it scores best. Extreme Diff isn’t connected to Wordle.' },
    { q: 'Is it like Krillion?', onlyHere: true, a: 'It has the same shape: seven rounds, a timer, and the same ones for everybody each day. The question is different. In Krillion, rare answers score best. Here it’s the closest win, and every answer is a real animal. Extreme Diff is made by Animal Battle Stats and isn’t connected to Krillion.', link: { href: '/games-like-krillion', text: 'More games like Krillion' } },
    { q: 'Is there another daily game?', onlyHere: true, a: 'Two more. In ' + TITLE + ' you name an animal nobody else thinks of, seven questions a day. In Mystery Fighter one animal hides in the arena every day, and you send others to fight it until you know who it is.', link: { href: '/rare-spawn', text: 'Play ' + TITLE } },
    { q: 'Can I play it with friends?', a: 'Yes. Start a league and send its link. Everyone who opens it is in one table with you, for today, the week and all time. Nobody has to sign up.' },
    { q: 'Can I play it on stream?', a: 'Yes. Your viewers type animals, the most typed one fights for them, and you try to win by less.', link: { href: '/vs-chat', text: 'You vs. your chat' } }
];
