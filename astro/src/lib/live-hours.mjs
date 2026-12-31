// The days on which our own stream may be on. Only then does a page ask the site whether it really is (/api/live, docs/live-line.md).
// Whole days, because the hour of a stream moves and a page must not need a new version for that.
const HOURS = [
    ['2026-12-25T06:00Z', '2027-04-01T05:00Z'] // December 25 to March 31, Central: there is a round every day now
];

export const mayBeLive = (now, hours = HOURS) => hours.some(([from, until]) => now >= Date.parse(from) && now < Date.parse(until));
