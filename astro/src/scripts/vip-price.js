// Only split a dollar price with exactly two cents digits. Keep the spoken text intact.
export function priceLabel(text) {
    const label = document.createElement('span');
    label.className = 'price';
    const parts = /^\$(\d+)\.(\d{2})$/.exec(text);
    if (!parts) label.textContent = text;
    else {
        label.setAttribute('role', 'img');
        label.setAttribute('aria-label', text);
        label.innerHTML = '<i>$</i>' + parts[1] + '<i>' + parts[2] + '</i>';
    }
    return label;
}

export function planName(plan) {
    return { month: '30 days', forever: 'Forever', friends: 'You and 3 friends' }[plan];
}

export function planDetail({ plan, price, each }, brief = false) {
    if (plan === 'forever') return 'You pay once.';
    if (plan === 'friends') return 'Forever.' + (brief ? '' : ' ' + each + ' each.');
    const dollars = /^\$\d+(?:\.\d{1,2})?$/.test(price);
    const cents = dollars && Math.round(Math.round(Number(price.slice(1)) * 100) / 30);
    return (!brief && cents ? cents + '¢ a day. ' : '') + "Doesn't renew.";
}

export function offerLine(offer) {
    return planName(offer.plan) + ', ' + offer.price + '. ' + planDetail(offer, true);
}

export function priceSign({ plan, left, first, price, later }) {
    if (plan !== 'forever' || !(left > 0 && first >= left && later)) return '';
    const start = left > first / 2 ? 'First ' + first + (first === 1 ? ' person' : ' people') : left + ' left at ' + price;
    return start + ', then ' + later;
}
