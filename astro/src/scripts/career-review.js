import '../styles/career-review.css';
import { measure } from './analytics.js';

// Public profiles never mount this control. Wait for a tap before loading the battle
// model or asking for a page of personal fights, even if the record is in view.
export function showCareer(spot, guest, animals, stats) {
    spot.className = 'ar-career';
    spot.innerHTML = `<button type="button" class="ar-open" aria-expanded="false" aria-controls="ar-history">
        <span>My best picks<small>See your closest wins and review your rounds</small></span>
        <b aria-hidden="true">›</b></button><div id="ar-history" hidden></div>`;
    spot.hidden = false;
    const button = spot.querySelector('button');
    const target = spot.querySelector('#ar-history');
    let request;
    const show = () => {
        target.hidden = !target.hidden;
        button.setAttribute('aria-expanded', String(!target.hidden));
        if (target.hidden || request) return;
        measure('career_open');
        target.innerHTML = '<p role="status">Checking your saved fights…</p>';
        request = import('./career-history.js').then(({ historyOf }) => {
            if (spot.isConnected) return historyOf(target, guest, animals, stats);
        }).catch(() => {
            request = null;
            target.innerHTML = '<p role="status">Couldn’t load your fights. <button class="ar-more">Try again</button></p>';
            target.querySelector('button').onclick = () => { target.hidden = true; show(); };
        });
    };
    button.onclick = show;
    if (new URLSearchParams(location.search).get('review') === '1' && location.hash === '#record') show();
}
