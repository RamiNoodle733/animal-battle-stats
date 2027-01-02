// A card leans towards the mouse, in 3D (site.js loads this where there is one).
let active = null;
document.addEventListener('pointermove', (event) => {
    // Cards on the home ring turn with the ring, not with the pointer.
    const card = event.target.closest('.card:not([data-ring] .card)');
    if (active && active !== card) {
        active.style.removeProperty('--rx');
        active.style.removeProperty('--ry');
    }
    active = card;
    if (!card) return;
    const box = card.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    card.style.setProperty('--ry', `${((x - 0.5) * 18).toFixed(2)}deg`);
    card.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(2)}deg`);
    card.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    card.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
}, { passive: true });
document.addEventListener('pointerleave', () => {
    active?.style.removeProperty('--rx');
    active?.style.removeProperty('--ry');
});
