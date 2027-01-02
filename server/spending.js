'use strict';

// Every gigabyte above the plan's five costs money, and the host knows no ceiling. So this is ours, for any 24 hours: one address gets one gigabyte,
// everybody together ten. A player needs less than one megabyte, but phones of one provider share an address, so the first number is generous.
// Each answer counts for a thousand bytes more than it has: the host adds its own lines and the encryption, and most answers ask the database.
const EACH = 1e9, ALL = 10e9, MORE = 1000, DAY = 24 * 60 * 60 * 1000, KNOWN = 50000;

function createSpending({ now = Date.now, each = EACH, all = ALL, log = console } = {}) {
    let since = now(), total = 0, told = false, by = new Map();
    const fresh = () => {
        if (now() - since < DAY) return;
        since = now();
        total = 0;
        told = false;
        by = new Map();
    };
    return {
        add(address, bytes) {
            fresh();
            total += bytes + MORE;
            if (!address) return;
            // Too many addresses for the memory: only those that took much are worth remembering.
            if (by.size >= KNOWN && !by.has(address)) for (const [one, sum] of by) if (sum < each / 100) by.delete(one);
            by.set(address, (by.get(address) || 0) + bytes + MORE);
        },
        // The status to answer with, or nothing when all is well.
        over(address) {
            fresh();
            if (total >= all) {
                if (!told) log.error(`[spending] ${Math.round(total / 1e6)} MB since ${new Date(since).toISOString()}: nothing more until a day after that`);
                told = true;
                return 503;
            }
            return (by.get(address) || 0) >= each ? 429 : null;
        },
        megabytes: () => Math.round(total / 1e6),
        // How close one address comes, for the log: phones of one provider share theirs.
        biggest() {
            let most = 0;
            for (const sum of by.values()) if (sum > most) most = sum;
            return Math.round(most / 1e6);
        }
    };
}

module.exports = { createSpending };
