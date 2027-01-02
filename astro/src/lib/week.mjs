export const FIRST = Date.UTC(2026, 11, 28);
export const WEEK = 7 * 86400000;

const LATER = 8 * 3600000;
export const weekOfDay = day => Math.floor((day + 1) / 7);
export const firstDayOfWeek = n => 7 * n - 1;
export const weekOf = now => Math.floor((now - FIRST - (now >= FIRST + WEEK ? LATER : 0)) / WEEK) + 1;
export const weekStart = (n) => FIRST + (n - 1) * WEEK + (n > 1 ? LATER : 0);
export const weekEnd = (n) => weekStart(n + 1);
export const began = (now) => weekOf(now) >= 1;
