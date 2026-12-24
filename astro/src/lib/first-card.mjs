// The card a guest picked on /collection. It waits in this tab until there is an account to put it in.
const KEY = 'abs:first-card';

export function firstCard() {
    try { return globalThis.sessionStorage.getItem(KEY) || ''; } catch { return ''; } // storage is blocked
}
export function keepFirst(slug = '') {
    try { if (slug) globalThis.sessionStorage.setItem(KEY, slug); else globalThis.sessionStorage.removeItem(KEY); } catch { /* storage is blocked */ }
}
