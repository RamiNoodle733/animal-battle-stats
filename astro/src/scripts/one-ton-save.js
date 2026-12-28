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
        const pending = Object.entries(readTon().runs || {}).filter(([, row]) => row.pending)
            .sort(([, a], [, b]) => Number(b.key === today) - Number(a.key === today));
        for (const [id, row] of pending) {
            const { key, picks, stopped } = row;
            const extra = row.archive || typeof key === 'string';
            if (!extra && key < today - 7) continue;
            const body = { ...(row.archive ? { friendDay: key } : extra ? { code: key, ...(row.attempt && { start: row.attempt }) } : { day: key }), picks, stopped };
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
            if (data) onSave(data);
        }
    }).catch(() => { /* offline, retry when the page opens again */ });
    return saving;
}
