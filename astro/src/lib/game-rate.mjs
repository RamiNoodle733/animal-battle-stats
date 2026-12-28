export const TIERS = 'SABCDF';
export const MIN_PLAYERS = 20;

export function rating(counts = []) {
    const votes = counts.reduce((sum, n) => sum + n, 0);
    const points = counts.reduce((sum, n, index) => sum + n * (5 - index), 0);
    const average = votes ? points / votes : 0;
    return { votes, average, tier: votes ? TIERS[5 - Math.round(average)] : null };
}

// The roster is already in real strength order. Keep that order on ties.
export function nextAnimal(slugs, animals, rated, skipped) {
    let next;
    let fewest = Infinity;
    for (const slug of slugs) {
        if (rated.has(slug) || skipped.has(slug)) continue;
        const { votes } = rating(animals[slug]);
        if (votes < fewest) {
            next = slug;
            fewest = votes;
        }
    }
    return next;
}

export function playerList(slugs, { people, animals }) {
    if (people < MIN_PLAYERS) return null;
    const ranked = [];
    const waiting = [];
    for (const slug of slugs) {
        const result = rating(animals[slug]);
        if (result.votes < 3) waiting.push(slug);
        else ranked.push({ slug, ...result });
    }
    ranked.sort((a, b) => b.average - a.average);
    return { ranked, waiting };
}

export function progress(people) {
    if (!people) return 'Nobody has rated yet. The list below is ours: how strong the real animals are.';
    return `${people} of ${MIN_PLAYERS} players have rated so far. Until then the list below is ours: how strong the real animals are.`;
}
