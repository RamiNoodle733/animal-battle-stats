export const ONE_TAP = true;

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
