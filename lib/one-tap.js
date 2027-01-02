'use strict';

// Works even when the password field was left out of a query.
function needsPassword(user) {
    return Boolean(user?.quickAt && !user.passwordChangedAt && !user.roblox?.userId
        && !user.authProviders?.some(({ provider }) => ['google', 'github', 'roblox'].includes(provider)));
}

module.exports = { needsPassword };
