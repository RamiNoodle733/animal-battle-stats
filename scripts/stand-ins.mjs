import { isMachineName, standIn } from '../lib/names.js';

let offset = 0;
do {
    const response = await fetch('https://animalbattlestats.com/api/community?action=leaderboard&limit=50&offset=' + offset);
    if (!response.ok) throw new Error('Leaderboard unavailable');
    const page = await response.json();
    for (const player of page.data) {
        const username = player.profileUrl?.split('/').pop() || player.username;
        if (isMachineName(username)) console.log([username, player.profileAnimal || '', standIn({ ...player, username })].join('\t'));
    }
    offset = page.nextOffset ?? (page.data.length === 50 ? offset + 50 : null);
} while (offset !== null);
