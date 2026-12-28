export const ONE_TAP = true;

// A sign-in lasts 7 days and the first answer of action=me renews it, also later (lib/auth.js renewalCandidate).
// Whoever was away for longer waits for that answer before anything else asks as them. Nobody else waits.
export function longAway() {
    try {
        const storage = globalThis.localStorage;
        return storage.getItem('abs:in') !== null && Date.now() - Number(storage.getItem('abs:seen')) > 6 * 86400000;
    } catch { return false; }
}

export function canQuick() {
    try {
        if (!ONE_TAP || globalThis.navigator.cookieEnabled === false) return false;
        const storage = globalThis.localStorage;
        if (storage.getItem('abs:been') !== null || storage.getItem('abs:in') !== null) return false;
        // Private storage can allow reads but reject writes.
        storage.setItem('abs:probe', '1');
        const works = storage.getItem('abs:probe') === '1';
        storage.removeItem('abs:probe');
        return works;
    } catch { return false; }
}
