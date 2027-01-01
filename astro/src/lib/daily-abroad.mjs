// The daily game's own address in the other languages it speaks: /ja/extreme-diff and so on (pages/[tongue]/extreme-diff.astro).
export const LOADING = Object.freeze({ de: 'Lädt…', es: 'Cargando…', fr: 'Chargement…', it: 'Caricamento…', ja: '読み込み中…', pl: 'Ładowanie…', pt: 'Carregando…', ru: 'Загрузка…' });
export const CODES = Object.keys(LOADING);
export const pathIn = (code) => `/${code}/extreme-diff`;
