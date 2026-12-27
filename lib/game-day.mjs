export const DAY = 86400000;
const FIRST = Date.UTC(2026, 11, 22);

export const dayNumber = (now) => Math.floor((now - FIRST) / DAY);
export const dayStart = (day) => FIRST + day * DAY;
