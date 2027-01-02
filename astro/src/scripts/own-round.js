import engineModule from '../../../js/battle-engine.js';
import { canFight } from '../lib/extreme-diff.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { authApi, escapeHtml, loadAnimalIndex } from './site.js';
import { measure, visitStep } from './analytics.js';
import { toModel } from './fighter.js';
import { extremeAnimals } from './extreme-animals.js';
import { shareGame } from './share-game.js';

export const engine = engineModule || globalThis.ABSBattleEngine;
export const root = document.querySelector('[data-own]');
export const $ = selector => root.querySelector(selector);
export const message = $('[data-message]');
export const photo = animal => animal ? '<img src="' + escapeHtml(animal.i) + '" alt="' + escapeHtml(animal.n) + '">' : '';

const storage = 'abs:own-round';
export const device = {};
try { Object.assign(device, JSON.parse(localStorage.getItem(storage))); } catch { /* Private storage. */ }
export function remember(changes) {
    Object.assign(device, changes);
    try { localStorage.setItem(storage, JSON.stringify(device)); } catch { /* Keep this tab working. */ }
}
if (!device.key) remember({ key: Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('') });

export function count(event) {
    // A previous visit today may already have counted this round.
    if (event === 'own_play') visitStep('play');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(Date.now());
    const key = storage + ':' + event;
    try {
        if (localStorage.getItem(key) === today) return;
        localStorage.setItem(key, today);
    } catch {
        if (device[event] === today) return;
        device[event] = today;
    }
    // Keep the new event names out of the daily game's initial download.
    COUNTED.add(event);
    measure(event);
}

export async function call(action, fields = {}) {
    const { ok, body } = await authApi('own-round', { method: 'POST', body: { do: action, key: device.key, ...fields } });
    if (body.why === 'name') body.error = 'Pick another nickname.';
    if (body.why === 'taken') body.error = 'Somebody here has that nickname. Add something to it.';
    if (!ok || !body.data) throw Object.assign(new Error(body.error || 'Check your connection and try again.'), { why: body.why });
    return body.data;
}

export function share(code, text = 'I picked 7 animals. Can you beat them, but only barely?', node = message) {
    node.textContent = '';
    return shareGame(text, location.origin + '/round/' + code, 'own_round', node, 'Link copied.');
}

export async function roster(playing = false) {
    const animals = await (playing ? extremeAnimals() : loadAnimalIndex());
    if (!animals.length) throw new Error('Reload to get the animals.');
    const models = { land: new Map(), water: new Map() };
    for (const animal of animals) {
        for (const arena of Object.keys(models)) {
            if (canFight(animal, arena)) models[arena].set(animal.s, toModel(animal));
        }
    }
    return { animals, models, bySlug: new Map(animals.map(a => [a.s, a])) };
}
