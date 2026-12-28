function normalize(value) {
    return String(value || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

export const simple = (text) => text.toLowerCase().replace(/['’]/g, '').replaceAll('-', ' ').trim();

export function searchAnimals(list, query, limit = 12) {
    const q = normalize(query).trim();
    if (!q) return list.slice(0, limit);
    const typed = simple(q);
    const results = [];
    for (const animal of list) {
        const name = normalize(animal.n);
        const sci = normalize(animal.sci);
        let score = 0;
        if (name === q) score = 100;
        else if (typed && animal.o?.some((other) => simple(other) === typed)) score = 95;
        // The last word says what the animal is: "lion" is the African Lion before the Lionfish.
        else if (name.endsWith(` ${q}`)) score = 90;
        else if (name.startsWith(q)) score = 80;
        else if (name.split(/[\s-]+/).some((word) => word.startsWith(q))) score = 60;
        else if (name.includes(q)) score = 40;
        else if (typed && animal.o?.some((other) => simple(other).startsWith(typed))) score = 35;
        else if (sci.includes(q)) score = 30;
        else if (normalize(animal.t).startsWith(q) || normalize(animal.c).startsWith(q)) score = 10;
        if (score) results.push({ animal, score: score - animal.r / 1000 });
    }
    return results.sort((a, b) => b.score - a.score).slice(0, limit).map((entry) => entry.animal);
}

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
