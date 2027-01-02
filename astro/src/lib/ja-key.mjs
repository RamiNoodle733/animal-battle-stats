// read is savedGame, which already validates both arrays and their lengths.
// Never use a question, date or score from the address to select a day's answers.
export function previousDrive(today, first, read) {
    for (let day = today - 1; day >= first && day >= today - 7; day--) {
        const save = read(day);
        if (Array.isArray(save?.typed) && save.typed.length === 7 && Array.isArray(save.picks) && save.picks.length === 7) {
            return { day, save, title: day === today - 1 ? 'Yesterday’s answers' : 'Last time’s answers' };
        }
    }
}

export function countOnce(name, today, measure) {
    const key = 'abs:' + name;
    try {
        if (globalThis.localStorage.getItem(key) === String(today)) return;
        globalThis.localStorage.setItem(key, String(today));
        measure(name);
    } catch { /* Without storage we cannot establish a return visit. */ }
}
