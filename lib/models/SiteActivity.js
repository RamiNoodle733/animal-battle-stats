/**
 * SiteActivity Model - Persistent cumulative analytics events.
 */

const mongoose = require('mongoose');

const SiteActivitySchema = new mongoose.Schema({
    discordMessageId: {
        type: String,
        trim: true
    },
    source: {
        type: String,
        enum: ['live', 'import'],
        default: 'live',
        index: true
    },
    eventType: {
        type: String,
        required: true,
        index: true,
        trim: true
    },
    occurredAt: {
        type: Date,
        required: true,
        default: Date.now,
        index: true
    },
    username: {
        type: String,
        default: 'Anonymous',
        index: true,
        trim: true
    },
    // Whose event it is. Only the server fills it; the name above stays what it was at that moment.
    accountId: {
        type: mongoose.Schema.Types.ObjectId,
        default: undefined
    },
    expiresAt: Date,
    visitorHash: {
        type: String,
        default: null,
        index: true
    },
    page: {
        type: String,
        default: null,
        index: true,
        trim: true
    },
    locationKey: {
        type: String,
        default: null,
        index: true
    },
    locationRaw: {
        type: String,
        default: null
    },
    city: {
        type: String,
        default: null,
        index: true
    },
    region: {
        type: String,
        default: null,
        index: true
    },
    country: {
        type: String,
        default: null,
        index: true
    },
    coordinates: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        source: { type: String, default: null }
    },
    device: {
        type: String,
        default: null,
        index: true
    },
    browser: {
        type: String,
        default: null,
        index: true
    },
    os: {
        type: String,
        default: null,
        index: true
    },
    screenSize: {
        type: String,
        default: null
    },
    language: {
        type: String,
        default: null
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    // History only. Until 4.26 each event was also posted to Discord and Slack,
    // and these two records tracked that delivery. Nothing writes them for a
    // new event (the feed was removed in 4.27.0); they stay in the schema so the
    // stored events from before read back unchanged. Imported events
    // (scripts/migrations/import-site-activity.js) still set discordDelivery to
    // name the Discord message they came from.
    discordDelivery: {
        status: {
            type: String,
            enum: ['pending', 'sent', 'failed'],
            default: undefined
        },
        eventId: { type: String, default: null, trim: true },
        messageId: { type: String, default: null, trim: true },
        attempts: { type: Number, default: 0, min: 0 },
        lastAttemptAt: { type: Date, default: null },
        nextAttemptAt: { type: Date, default: null },
        sentAt: { type: Date, default: null },
        lastError: { type: String, default: null },
        leaseToken: { type: String, default: null },
        leaseExpiresAt: { type: Date, default: null }
    },
    // Same shape as discordDelivery; written only while Slack was configured.
    slackDelivery: {
        status: {
            type: String,
            enum: ['pending', 'sent', 'failed'],
            default: undefined
        },
        eventId: { type: String, default: null, trim: true },
        messageId: { type: String, default: null, trim: true },
        attempts: { type: Number, default: 0, min: 0 },
        lastAttemptAt: { type: Date, default: null },
        nextAttemptAt: { type: Date, default: null },
        sentAt: { type: Date, default: null },
        lastError: { type: String, default: null },
        leaseToken: { type: String, default: null },
        leaseExpiresAt: { type: Date, default: null }
    }
}, {
    timestamps: true,
    collection: 'siteactivity'
});

SiteActivitySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
SiteActivitySchema.index({ username: 1, occurredAt: -1, _id: -1 });
SiteActivitySchema.index(
    { accountId: 1, occurredAt: -1, _id: -1 },
    { partialFilterExpression: { accountId: { $exists: true } } }
);
SiteActivitySchema.index({ locationKey: 1, occurredAt: -1 });
SiteActivitySchema.index({ eventType: 1, occurredAt: -1 });
SiteActivitySchema.index({ page: 1, occurredAt: -1 });
SiteActivitySchema.index({ visitorHash: 1, occurredAt: -1 });
// The four delivery indexes (discordDelivery.status, slackDelivery.status, and
// each with nextAttemptAt) served the retry queue and are no longer declared.
// Mongoose never drops an index, so a database made before 4.27.0 still has
// them until someone drops them by hand; nothing queries them.
SiteActivitySchema.index(
    { 'discordDelivery.eventId': 1 },
    {
        unique: true,
        partialFilterExpression: {
            'discordDelivery.eventId': { $type: 'string' }
        }
    }
);
SiteActivitySchema.index(
    { discordMessageId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            discordMessageId: { $exists: true }
        }
    }
);

module.exports = mongoose.models.SiteActivity || mongoose.model('SiteActivity', SiteActivitySchema);
