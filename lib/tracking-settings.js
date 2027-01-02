'use strict';

// The owner's tracking settings (Community → Events → Settings):
//
//   excludedAccounts  saved Events view exclusions; collection always includes everyone.
//
// Kept in Mongo (SiteSetting "tracking") so it changes without a deploy, and
// cached for half a minute per server instance. Until 4.26 this also held which
// events were posted to Discord; that feed is gone and a saved "discord" entry
// is ignored.

const mongoose = require('mongoose');
const SiteSetting = require('./models/SiteSetting');

const KEY = 'tracking';
const CACHE_MS = 30 * 1000;
const DEFAULT_IGNORED = Object.freeze([]);
const MAX_IGNORED = 50;

const nameKey = (value) => String(value || '').trim().toLowerCase();

function cleanUsername(value) {
    const text = String(value || '').trim().replace(/^@/, '');
    return /^[A-Za-z0-9_.-]{1,40}$/.test(text) ? text : null;
}

function normalize(value) {
    const source = value && typeof value === 'object' ? value : {};
    const seen = new Set();
    const ignored = [];
    // Legacy exclusions are view preferences now. Never suppress collection.
    const list = Array.isArray(source.excludedAccounts) ? source.excludedAccounts : Array.isArray(source.ignored) ? source.ignored : [];
    for (const entry of list) {
        const username = cleanUsername(typeof entry === 'string' ? entry : entry?.username);
        if (!username || seen.has(nameKey(username)) || ignored.length >= MAX_IGNORED) continue;
        seen.add(nameKey(username));
        const userId = mongoose.isValidObjectId(entry?.userId) ? String(entry.userId) : null;
        ignored.push({ username, userId, addedAt: entry?.addedAt ? new Date(entry.addedAt).toISOString() : null });
    }
    return {
        ignored: [],
        excludedAccounts: ignored
    };
}

let cache = null;

async function getTrackingSettings() {
    if (cache && cache.expires > Date.now()) return cache.value;
    // Without a connection a query would wait for one; the defaults stand in.
    if (mongoose.connection.readyState !== 1) return normalize(null);
    let value;
    try {
        const doc = await SiteSetting.findById(KEY).lean();
        value = normalize(doc ? doc.value : null);
    } catch (error) {
        console.warn('Tracking settings unavailable:', error.message);
        return cache?.value || normalize(null);
    }
    cache = { value, expires: Date.now() + CACHE_MS };
    return value;
}

async function saveTrackingSettings(next, updatedBy = null) {
    const value = normalize(next);
    await SiteSetting.updateOne({ _id: KEY }, { $set: { value, updatedBy } }, { upsert: true });
    cache = { value, expires: Date.now() + CACHE_MS };
    return value;
}

function resetTrackingCache() {
    cache = null;
}

// True when the account (by id, or by name for events that only carry one) is not tracked.
function isIgnoredAccount(settings, { userId = null, username = null } = {}) {
    const ignored = settings?.ignored || [];
    if (!ignored.length) return false;
    const id = userId ? String(userId) : null;
    const name = nameKey(username);
    return ignored.some((entry) => (id && entry.userId === id) || (name && name !== 'anonymous' && nameKey(entry.username) === name));
}

// The same account can open a game in several tabs or on two phones.
// Reserve the event before writing. A failed write lets the next visit try.
const pages = new Map();
let pageDay;
function reservePage(id, type, page) {
    if (!id || typeof page !== 'string' || !/^\/(ja|ar|ko)(?:\/|$)/.test(page)) return () => {};
    const day = Math.floor(Date.now() / 86400000);
    if (day !== pageDay) {
        pages.clear();
        pageDay = day;
    }
    const key = id + ':' + type + ':' + page.slice(0, 256).split(/[?#]/)[0].replace(/\/$/, '');
    if (pages.has(key)) return null;
    if (pages.size >= 100000) pages.delete(pages.keys().next().value);
    pages.set(key, day);
    return () => { if (pages.get(key) === day) pages.delete(key); };
}

module.exports = {
    reservePage,
    DEFAULT_IGNORED,
    cleanUsername,
    getTrackingSettings,
    isIgnoredAccount,
    normalizeTrackingSettings: normalize,
    resetTrackingCache,
    saveTrackingSettings
};
