// The same two rows on the initial pair, a new pick and both daily views.
export function grade(levels, value) {
    return Object.keys(levels).find(letter => value >= levels[letter]) || 'D';
}

export function guideBadges(animal) {
    const badge = word => `<span class="fg-${word.split(' ')[0].toLowerCase()}">${word}</span>`;
    return `<div class="fg-badge">${[animal.region, animal.class].filter(Boolean).map(badge).join('')}</div>`;
}

export function guideRow(label, value, max, letter, text, spoken) {
    return `<div class="fg-row" role="img" aria-label="${spoken}, grade ${letter}">
        <span>${label}</span><span class="fg-bar"><i style="width:${100 * value / max}%"></i></span>
        <span class="fg-grade fg-${letter}">${letter}</span><em>${text}</em></div>`;
}

export function guideStats(animal, letters, health, count = 1) {
    const { damage, bites } = animal;
    function row(label, value, max, levels, text, spoken) {
        return guideRow(label, value, max, grade(levels, value), text, spoken + (count > 1 ? ' each' : ''));
    }
    return `${guideBadges(animal)}
        <div class="gf-health" role="group" aria-label="Health"><i></i><span>${health}</span></div>
        ${row('Damage', damage, 40, letters.damage, damage, 'Damage ' + damage)}
        ${row('Bite spd', bites, 2, letters.bites, bites.toFixed(1) + '/s', 'Bites per second ' + bites)}`;
}
