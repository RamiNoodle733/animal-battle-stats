const key = (day) => 'abs-next-' + day;
const memory = new Map();

export function readGuess(day) {
    let value = memory.get(day);
    try { value ||= JSON.parse(globalThis.localStorage.getItem(key(day))); } catch { /* private browsing */ }
    return typeof value?.guess === 'string' && value.guess ? value : null;
}

export function keepGuess(day, fields) {
    const value = { guess: '', receipt: null, opened: false, ...readGuess(day), ...fields };
    try { globalThis.localStorage.setItem(key(day), JSON.stringify(value)); }
    catch { memory.set(day, value); }
}

export function forgetOld(today) {
    try {
        for (const name of Object.keys(globalThis.localStorage)) {
            const match = /^abs-next-(\d+)$/.exec(name);
            if (match && Number(match[1]) < today - 7) globalThis.localStorage.removeItem(name);
        }
    } catch { /* storage is blocked */ }
}
