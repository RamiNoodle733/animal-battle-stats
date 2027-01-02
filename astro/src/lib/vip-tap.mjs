/* global URLSearchParams, sessionStorage */
const key = 'abs:vip-tap';

function fresh({ time }, now) {
    return Number.isSafeInteger(time) && time > 0 && time <= now && now - time < 30 * 60 * 1000;
}

// The URL chooses a plan, but only a tap in this tab can continue to payment.
const shop = /^\/(?:([a-z]{2})\/)?vip\/?\?[^#]+$/;
export function tapFor(path, tap, now = Date.now()) {
    const match = shop.exec(path);
    if (!tap || !fresh(tap, now) || !match || tap.language !== match[1]) return null;
    const query = new URLSearchParams(path.slice(path.indexOf('?')));
    if (query.has('gift') || query.has('paid') || query.getAll('plan').length !== 1 ||
        !['month', 'forever', 'friends'].includes(tap.plan) || query.get('plan') !== tap.plan ||
        typeof tap.price !== 'string' || !tap.price.trim() || !Number.isSafeInteger(tap.number) || tap.number < 1) return null;
    return tap;
}

export function rememberTap(path, { plan, price }, number) {
    const tap = tapFor(path, { plan, price, number, time: Date.now(), language: shop.exec(path)?.[1] });
    try {
        if (tap) sessionStorage.setItem(key, JSON.stringify(tap));
        else sessionStorage.removeItem(key);
    } catch { /* Signup also works without storage. */ }
}

// Account pages only preview. The shop takes the tap before waiting for the account or offers.
export function readTap(path, consume = false) {
    try {
        const raw = sessionStorage.getItem(key);
        if (consume) sessionStorage.removeItem(key);
        return tapFor(path, JSON.parse(raw));
    } catch { return null; }
}

export function canResume(tap, user, offer, now = Date.now()) {
    return Boolean(tap && fresh(tap, now) && user && !user.vip &&
        offer?.plan === tap.plan && offer.price === tap.price);
}
