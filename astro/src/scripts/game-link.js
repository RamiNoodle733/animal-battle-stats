// Capture this round before a player can start the next one while the result module loads.
export function gameLink(anchor, answer, value, fresh) {
    import('./game-finish.js').then(({ finish }) => anchor.isConnected && finish(anchor, answer, value, fresh)).catch(() => {
        // A record is optional. The game's own result and reward still work offline.
    });
}
