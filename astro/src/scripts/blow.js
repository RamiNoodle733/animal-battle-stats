// The number that flies off an animal when it is hit. Quick blows add up in one number, so that it can still be read.
export function blow(card, lost) {
    const now = performance.now();
    let number = card.querySelector('.blow');
    if (!number || now - number.began > 240) {
        number?.remove();
        number = document.createElement('em');
        number.className = 'blow';
        number.began = now;
        number.lost = 0;
        card.append(number);
        number.animate([{ opacity: 0, transform: 'translateY(12px) scale(.5)' }, { opacity: 1, transform: 'scale(1.3)', offset: .22 },
            { opacity: 1, transform: 'translateY(-14px)', offset: .7 }, { opacity: 0, transform: 'translateY(-30px)' }], { duration: 700, easing: 'ease-out' }).onfinish = event => event.target.effect.target.remove();
    }
    number.lost += lost;
    number.textContent = '−' + Math.max(1, Math.round(number.lost));
}
