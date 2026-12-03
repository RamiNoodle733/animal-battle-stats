// A game's page under /games ([slug].astro): the stage tabs (trailer and pictures, how to play, questions). A trailer
// that is playing stops when its tab is left. The open tab is kept in the address (#play, #faq).
import { stopTrailers } from './trailer.js';

const root = document.querySelector('[data-game-page]');
const tabs = [...root.querySelectorAll('[data-tab]')];
const panes = [...root.querySelectorAll('[data-pane]')];

function showTab(id, { remember = true } = {}) {
    const tab = tabs.find((node) => node.dataset.tab === id) || tabs[0];
    tabs.forEach((node) => node.setAttribute('aria-selected', String(node === tab)));
    for (const pane of panes) {
        const on = pane.dataset.pane === tab.dataset.tab;
        if (!on && !pane.hidden) stopTrailers(pane);
        pane.hidden = !on;
    }
    if (remember) history.replaceState(history.state, '', tab === tabs[0] ? location.pathname : `#${tab.dataset.tab}`);
}

root.querySelector('[role="tablist"]').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (tab) showTab(tab.dataset.tab);
});
const wanted = location.hash.slice(1);
if (tabs.some((tab) => tab.dataset.tab === wanted)) showTab(wanted, { remember: false });
