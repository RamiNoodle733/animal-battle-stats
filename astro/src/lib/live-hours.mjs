// The days on which our own stream may be on. Only then does a page ask the site whether it really is (/api/live, docs/live-line.md).
// Whole days, because the hour of a stream moves and a page must not need a new version for that.
const HOURS = [
    ['2026-12-25T06:00Z', '2027-01-04T06:00Z'] // Friday, December 25 to Sunday, January 3, Central
];

export const mayBeLive = (now, hours = HOURS) => hours.some(([from, until]) => now >= Date.parse(from) && now < Date.parse(until));
