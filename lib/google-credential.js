'use strict';

// Google's one-tap sign-in (astro/src/scripts/one-tap.js) hands over a note, signed by Google, about who tapped. This reads it
// the way Google asks for: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const MINUTE = 60 * 1000;

// Google signs with a new key every few days, so an unknown one is looked up again, but not more than once a minute.
let keys = new Map();
let askedAt = 0;
let asking = null;

async function ask() {
    const answer = await fetch(KEYS, { signal: AbortSignal.timeout(5000) });
    if (!answer.ok) throw new Error(`Google's keys: ${answer.status}`);
    const list = (await answer.json()).keys.filter((key) => key.kty === 'RSA');
    keys = new Map(list.map((key) => [key.kid, crypto.createPublicKey({ key, format: 'jwk' })]));
}

async function keyOf(kid) {
    const age = Date.now() - askedAt;
    if (age > 24 * 60 * MINUTE || (!keys.has(kid) && age > MINUTE)) {
        askedAt = Date.now();
        asking = ask().catch((error) => console.error('Google sign-in keys:', error.message));
    }
    await asking;
    return keys.get(kid);
}

// Who tapped: { sub, email, emailVerified }. Google sends a name and a picture too, which nobody here needs. Throws at a note that
// isn't signed by Google, is meant for another site or is older than ten minutes.
async function readGoogleCredential(credential, clientId) {
    const key = await keyOf(jwt.decode(String(credential), { complete: true })?.header.kid);
    if (!key) throw new Error('Not signed by Google.');
    const said = jwt.verify(credential, key, { algorithms: ['RS256'], audience: clientId, issuer: ISSUERS, maxAge: '10m', clockTolerance: 60 });
    if (!said.sub || !said.email) throw new Error('Google did not return the required profile details.');
    return { sub: String(said.sub), email: String(said.email), emailVerified: said.email_verified === true || said.email_verified === 'true' };
}

module.exports = { readGoogleCredential };
