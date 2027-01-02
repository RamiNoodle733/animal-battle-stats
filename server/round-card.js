'use strict';

const { card, GOLD, LEFT, WIDE } = require('./player-card');

async function drawRound(root, { maker, first }, animal) {
    const { ctx, logo, text, box, heading, jpeg } = await card(root, animal, first);
    heading(maker, 116);
    text('made 7 fights', LEFT, 238, 72, { color: GOLD });
    ctx.drawImage(logo, LEFT, 289, 196, 130);
    text('Win, but', LEFT + 222, 344, 64);
    text('only barely', LEFT + 222, 411, 64);
    const gap = 8;
    const size = (WIDE - gap * 6) / 7;
    const brown = '#38291c';
    for (let i = 0; i < 7; i++) {
        const x = LEFT + i * (size + gap);
        box(x, 481, size, size, 7, i ? brown : GOLD);
        text(i ? '?' : '1', x + size / 2, 534, 49, { align: 'center', color: i ? GOLD : brown });
    }
    return jpeg();
}

module.exports = { drawRound };
