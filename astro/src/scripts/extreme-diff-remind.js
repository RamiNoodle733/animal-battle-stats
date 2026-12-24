// "Remind me every day" under the time of the next fights (lib/reminder.mjs), and whether it brings anybody back.
import { FILE, reminderLink } from '../lib/reminder.mjs';
import { insideApp } from '../lib/in-app.mjs';
import { tongue } from '../lib/tongue.mjs';
import { measure } from './analytics.js';

const KEY = 'abs:remind'; // { day: when they last tapped it, used: the entry has opened the game since }
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const write = (value) => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage is blocked */ } };

// back: this device finished yesterday's fights, and here it is again. Gives back draw(over): today's are finished.
export function makeReminder({ link, today, back }) {
    const before = read();
    const address = new URL(location.href);
    if (address.searchParams.get('from') === 'calendar') {
        address.searchParams.delete('from'); // a copied link shouldn't say so
        history.replaceState(history.state, '', address);
        write({ day: today, ...before, used: true });
        measure('reminder_open');
    }
    // Side by side these two say whether the reminder helps: who comes back the next day with one, and who without.
    if (back) measure(before && before.day < today ? 'puzzle_return_reminder' : 'puzzle_return');

    // Not where it can't work: inside TikTok and the like, and in the site on an iPhone's home screen.
    const works = !navigator.standalone && !insideApp(navigator.userAgent);
    link.addEventListener('click', () => {
        link.href = reminderLink(navigator.userAgent, Date.now(), tongue());
        measure('reminder_add');
        write({ ...read(), day: today });
    });
    return (over) => {
        const kept = read();
        // Whoever has it isn't asked again. After a tap that never led back here it returns in a week.
        const has = Boolean(kept) && (kept.used || (kept.day !== today && today - kept.day < 7));
        link.hidden = !over || !works || has;
        if (link.hidden) return;
        link.href = reminderLink(navigator.userAgent, Date.now(), tongue());
        link.target = link.getAttribute('href').startsWith(FILE) ? '' : '_blank';
    };
}
