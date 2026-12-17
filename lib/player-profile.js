'use strict';

const { isNameHidden } = require('./moderation');

// Display names can differ from login names. Only the current, visible account
// supplies a profile route; anonymous posts never call this a public identity.
function publicProfileUrl(user) {
    if (!user || typeof user.username !== 'string' || !user.username || isNameHidden(user)) return null;
    return `/profile/${encodeURIComponent(user.username)}`;
}

function needsPublicName(user) {
    if (user.publicNameChosen || user.requiresUsernameChange || user.usernameChanges?.length) return false;
    return Boolean(user.authProviders?.some((entry) => entry.provider === 'google')
        && /^trainer_(?:\d{4,6}|[0-9a-f]{10})$/i.test(user.username)
        && (!user.displayName || user.displayName === user.username));
}

module.exports = { publicProfileUrl, needsPublicName };
