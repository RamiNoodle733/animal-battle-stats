'use strict';

const settings = require('../data/own-rounds.json');
const { DAY } = require('../lib/game-day.mjs');
const { liveLocation } = require('./player-links');

const deadline = 1500;
function liveAddress(connect = () => require('../lib/mongodb').connectToDatabase()) {
    let cached, until = 0, source;
    async function latest(guest, now) {
        const controller = new AbortController();
        const query = async () => {
            await connect();
            if (controller.signal.aborted) return;
            const Round = require('../lib/models/OwnRound');
            const row = await Round.findOne({ guest, at: { $gte: new Date(now - 7 * DAY), $lte: new Date(now) } }, { _id: 1 })
                .sort({ at: -1 }).hint({ guest: 1, at: -1 })
                .setOptions({ maxTimeMS: deadline, signal: controller.signal }).lean();
            return row?._id;
        };
        let timer;
        try {
            const timeout = new Promise(resolve => {
                timer = setTimeout(() => { controller.abort(); resolve(); }, deadline);
            });
            return liveLocation(await Promise.race([query(), timeout]));
        } catch {
            return liveLocation();
        } finally { clearTimeout(timer); }
    }
    return () => {
        const guest = settings.stream;
        if (!/^[a-f0-9]{64}$/.test(guest)) return liveLocation();
        const now = Date.now();
        if (guest !== source || now >= until) {
            source = guest;
            until = now + 10000;
            // Share the pending read too, including its fallback on timeout.
            cached = latest(guest, now);
        }
        return cached;
    };
}

module.exports = { liveAddress, location: liveAddress() };
