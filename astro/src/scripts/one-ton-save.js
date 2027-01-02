// A single write records the pick, the personal totals and any pending save together.
const KEY = 'abs-one-ton';
let memory;
export function readTon() {
    if (memory) return memory;
    try { return JSON.parse(globalThis.localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export function writeTon(book) {
    try {
        globalThis.localStorage.setItem(KEY, JSON.stringify(book));
        memory = null;
    } catch { memory = book; }
}
let saving = Promise.resolve();
export function syncTon(authApi, today, onSave) {
    saving = saving.then(async () => {
        // A saved run can be a duplicate. Only celebrate a new payment for this run.
        const paid = new Set();
        const pending = Object.entries(readTon().runs || {}).filter(([, row]) => row.pending)
            .sort(([, a], [, b]) => Number(b.key === today) - Number(a.key === today));
        for (const [id, row] of pending) {
            const { key, picks, stopped } = row;
            const extra = row.archive || typeof key === 'string';
            if (!extra && key < today - 7) continue;
            const body = { ...(row.archive ? { friendDay: key } : extra ? { code: key, ...(row.attempt && { start: row.attempt }) } : { day: key }), picks, stopped };
            // The server pays only a run it knows the start of, and it may have been away when this one began.
            if (body.start) await authApi('allowance', { method: 'POST', body: { round: body.start, day: today, first: picks[0] } });
            const result = await authApi(extra ? 'ton-extra' : 'ton', { method: 'POST', body });
            const data = result.ok && result.body.data;
            if (!data && result.status !== 400) break;
            const book = readTon();
            if (book.runs?.[id]) {
                book.runs[id].pending = false;
                book.runs[id].saved = Boolean(data);
                if (extra && data) book.runs[id].paid = Boolean(data.xp || (data.duplicate && row.paid));
                writeTon(book);
            }
            if (data?.coins > 0 && !data.duplicate) paid.add(id);
            if (data) onSave(data);
        }
        return paid;
    }).catch(() => { /* offline, retry when the page opens again */ });
    return saving;
}
