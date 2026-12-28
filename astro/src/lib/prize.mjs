const names = ['coin', 'coin-turned', 'coin-side', 'medal-1', 'medal-2', 'medal-3', 'plate', 'level', 'flame'];
export const PRIZE = Object.fromEntries(names.map(name => {
    const path = '/images/ui/prize/' + name;
    return [name, { full: path + '.webp', small: path + '-96.webp' }];
}));

export function medal(rank, label = rank) {
    const art = PRIZE['medal-' + rank];
    return art ? `<img class="place-medal" src="${art.small}" width="34" height="34" loading="lazy" alt=""><span class="visually-hidden">${label}</span>` : label;
}
