// The hours in which our own stream may be on. Only then does a page ask the site whether it really is (/api/live, docs/live-line.md).
const HOURS = [
    ['2026-12-25T19:00Z', '2026-12-26T00:43Z'], // Friday, 1:00 to 6:43 PM Central
    ['2026-12-26T22:00Z', '2026-12-27T03:45Z'] // Saturday, 4:00 to 9:45 PM, when Friday falls through
];

export const mayBeLive = (now, hours = HOURS) => hours.some(([from, until]) => now >= Date.parse(from) && now < Date.parse(until));
