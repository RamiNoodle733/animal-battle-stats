import { recordLine } from '../lib/record-line.mjs';
import { rowKey } from '../../../lib/extreme-record.mjs';
import { accountRecord, deviceRecord, pendingKeys, prepareRecord } from './extreme-record.js';
import { authApi, loadAnimalIndex, visitor } from './site.js';

let current;
export async function showRoundRecord(link, game, today) {
    current?.abort();
    current = new AbortController();
    const { signal } = current;
    if (game.sent || game.past) { link.hidden = true; return; }
    const n = game.results.filter(result => result.grade === 'extreme').length;
    link.textContent = recordLine(n);
    link.hidden = !n;
    if (!n || game.themed || game.warm) return;
    const user = await visitor;
    if (signal.aborted || window.ABS_UNSURE) return;
    const show = total => {
        if (!signal.aborted && total >= n) link.textContent = recordLine(n, total);
    };
    if (!user) {
        await prepareRecord(loadAnimalIndex);
        return show(deviceRecord().grades.extreme);
    }
    const key = rowKey({ d: game.practice ? today : game.day, r: game.practice ? game.day : null });
    async function read() {
        const result = await accountRecord(authApi, user.id);
        if (result.ok) show(result.body.data?.grades?.extreme);
    }
    if (!pendingKeys().has(key)) return read();
    // The pay request starts the upload. Only count it after the server accepts this round.
    document.addEventListener('abs:record', function kept(event) {
        if (!event.detail.includes(key)) return;
        document.removeEventListener('abs:record', kept);
        read();
    }, { signal });
}
