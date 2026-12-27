export const FIRST = Date.UTC(2026, 11, 28);
export const WEEK = 7 * 86400000;

export const weekOf = (now) => Math.floor((now - FIRST) / WEEK) + 1;
export const weekStart = (n) => FIRST + (n - 1) * WEEK;
export const weekEnd = (n) => weekStart(n + 1);
export const began = (now) => weekOf(now) >= 1;
