/**
 * Email provider integration and notification email helpers.
 *
 * The default provider is webhook-based so production can point to SendGrid,
 * Resend, Postmark, or another service without adding vendor-specific code to
 * API routes. In local development, messages are logged instead of sent.
 */

const crypto = require('crypto');
const sunday = require('../data/sunday-mail.json');

const EMAIL_WEBHOOK_URL = process.env.EMAIL_WEBHOOK_URL || process.env.AUTH_EMAIL_WEBHOOK_URL;
// Optional bearer token sent with each webhook call. With it, EMAIL_WEBHOOK_URL can be
// Resend's own API (https://api.resend.com/emails), which takes this payload as it is.
const EMAIL_WEBHOOK_TOKEN = process.env.EMAIL_WEBHOOK_TOKEN;
const EMAIL_FROM = process.env.EMAIL_FROM || 'Animal Battle Stats <no-reply@animalbattlestats.com>';
const UNSUBSCRIBE_SECRET = process.env.UNSUBSCRIBE_SECRET || process.env.JWT_SECRET;

function getDefaultNotificationPreferences() {
    return {
        enabled: false,
        ...(sunday.on && { sundayPlace: false }),
        newFeatures: false,
        commentReplies: false,
        tournamentUpdates: false,
        unsubscribedAt: null
    };
}

function normalizeNotificationPreferences(raw = {}) {
    const defaults = getDefaultNotificationPreferences();
    return {
        enabled: Boolean(raw.enabled),
        ...(sunday.on && { sundayPlace: raw.sundayPlace === true }),
        newFeatures: Boolean(raw.newFeatures),
        commentReplies: Boolean(raw.commentReplies),
        tournamentUpdates: Boolean(raw.tournamentUpdates),
        unsubscribedAt: raw.unsubscribedAt || defaults.unsubscribedAt
    };
}

function preferencesAllowEmail(user, preferenceKey) {
    // Accounts made by Roblox sign-in hold an undeliverable .invalid placeholder address.
    if (String(user.email || '').toLowerCase().endsWith('.invalid')) return false;
    const preferences = normalizeNotificationPreferences(user.emailNotifications || {});
    return Boolean(preferences.enabled && preferences[preferenceKey] && !preferences.unsubscribedAt);
}

// Whether mail actually goes out; without a webhook, messages are only logged.
function emailConfigured() {
    return Boolean(EMAIL_WEBHOOK_URL);
}

async function sendEmail({ to, subject, text, html, headers = {}, idempotencyKey }) {
    const payload = {
        from: EMAIL_FROM,
        to,
        subject,
        text,
        html,
        headers
    };

    if (EMAIL_WEBHOOK_URL) {
        const response = await fetch(EMAIL_WEBHOOK_URL, {
            method: 'POST',
            signal: idempotencyKey ? AbortSignal.timeout(8000) : undefined,
            headers: { 'Content-Type': 'application/json', ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }), ...(EMAIL_WEBHOOK_TOKEN ? { Authorization: `Bearer ${EMAIL_WEBHOOK_TOKEN}` } : {}) },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`Email webhook failed with status ${response.status}`);
        }
        return { queued: true, provider: 'webhook' };
    }

    console.info('Email queued (configure EMAIL_WEBHOOK_URL to send):', {
        to,
        subject,
        text
    });
    return { queued: false, provider: 'console' };
}

function getSigningSecret() {
    if (!UNSUBSCRIBE_SECRET) {
        throw new Error('UNSUBSCRIBE_SECRET or JWT_SECRET is required for unsubscribe tokens');
    }
    return UNSUBSCRIBE_SECRET;
}

function signPayload(payload) {
    return crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
}

function createUnsubscribeToken(user, scope = 'all') {
    const payload = Buffer.from(JSON.stringify({
        userId: String(user._id || user.id),
        email: String(user.email || '').toLowerCase(),
        scope,
        version: 1
    })).toString('base64url');
    return `${payload}.${signPayload(payload)}`;
}

function verifyUnsubscribeToken(token) {
    const [payload, signature] = String(token || '').split('.');
    if (!payload || !signature) return null;

    const expected = signPayload(payload);
    const signatureBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (signatureBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
        return null;
    }

    try {
        return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch (_err) {
        return null;
    }
}

function buildUnsubscribeUrl(baseUrl, user, scope = 'all') {
    const url = new URL('/api/auth', baseUrl);
    url.searchParams.set('action', 'unsubscribe');
    url.searchParams.set('token', createUnsubscribeToken(user, scope));
    return url.toString();
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

module.exports = {
    buildUnsubscribeUrl,
    escapeHtml,
    createUnsubscribeToken,
    emailConfigured,
    getDefaultNotificationPreferences,
    normalizeNotificationPreferences,
    preferencesAllowEmail,
    sendEmail,
    verifyUnsubscribeToken
};
