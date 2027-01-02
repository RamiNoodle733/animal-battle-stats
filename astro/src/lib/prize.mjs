const names = ['coin', 'coin-turned', 'coin-side', 'medal-1', 'medal-2', 'medal-3', 'plate', 'level', 'flame'];
export const PRIZE = Object.fromEntries(names.map(name => {
    const path = '/images/ui/prize/' + name;
    return [name, { full: path + '.webp', small: path + '-96.webp' }];
}));

export function medal(rank, label = rank) {
    const art = PRIZE['medal-' + rank];
    return art ? `<img class="place-medal" src="${art.small}" width="34" height="34" loading="lazy" alt=""><span class="visually-hidden">${label}</span>` : label;
}

// The fifth color stays white. The spoken number keeps counting.
export function badgeName(level, prestige, say) {
    if (say) return prestige ? say('Level {n}, prestige {p}', { n: level, p: prestige }) : say('Level {n}', { n: level });
    return `Level ${level}` + (prestige ? `, prestige ${prestige}` : '');
}

export function badgeAttrs(level, prestige, say) {
    const label = badgeName(Number(level), Number(prestige), say);
    return `role="img" title="${label}" aria-label="${label}"` + (prestige > 0 ? ` data-prestige="${Math.min(5, prestige)}"` : '');
}

export function paintBadge(node, level, prestige, say) {
    node.title = badgeName(level, prestige, say);
    node.setAttribute('aria-label', node.title);
    node.setAttribute('role', 'img');
    if (prestige > 0) node.dataset.prestige = Math.min(5, prestige);
    else delete node.dataset.prestige;
    node.classList.toggle('is-long', level > 99);
    (node.querySelector('[data-level-badge]') || node).textContent = level;
}
