// Everything the game asks of the place it runs in, and everything YouTube wants to know, in this one file. The game itself
// never says "YouTube": another site gets a file of its own with the same names, and build.mjs picks it (--for <name>).
// The rules: https://developers.google.com/youtube/gaming/playables/certification/requirements
/* global ytgame */
const yt = typeof ytgame !== 'undefined' && ytgame.IN_PLAYABLES_ENV ? ytgame : null; // null on our own page: nothing is kept there
let loaded = false; // YouTube turns down a save that comes before its load

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export const host = {
    // Something to look at is on screen, then: somebody can play.
    first() { yt?.game.firstFrameReady(); },
    ready() { yt?.game.gameReady(); },

    // The game kept for this player, as text. Nothing kept is an empty string.
    async load() {
        for (let turn = 1; yt && turn <= 3; turn += 1) {
            try {
                const text = await yt.game.loadData();
                loaded = true;
                return text || '';
            } catch { await wait(400 * turn); }
        }
        return '';
    },
    save(text) {
        if (!yt || !loaded) return;
        Promise.resolve(yt.game.saveData(text)).catch(() => yt.health.logWarning());
    },
    // The best run. YouTube shows it beside the game.
    score(value) { Promise.resolve(yt?.engagement.sendScore({ value })).catch(() => { /* the next best one is sent again */ }); },

    // "pt-BR". On our own page: ?lang=pt, to look at it.
    async language() {
        try { if (yt) return await yt.system.getLanguage(); } catch { return 'en'; }
        return new URLSearchParams(location.search).get('lang') || 'en';
    },

    // YouTube's own mute button and its pause. There are none on our own page.
    sound: () => (yt ? yt.system.isAudioEnabled() : true),
    onSound(heard) { yt?.system.onAudioEnabledChange(heard); },
    onPause(run) { yt?.system.onPause(run); },
    onResume(run) { yt?.system.onResume(run); },
    // Something broke. Nothing about the player goes along.
    trouble() { yt?.health.logError(); }
};
