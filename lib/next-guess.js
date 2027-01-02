'use strict';

const { createHmac, timingSafeEqual } = require('node:crypto');
const { listAnimals } = require('./canonical-animals');

const roster = new Set(listAnimals().map(({ slug }) => slug));
const validGuess = (guess) => Number.isSafeInteger(guess?.day) && guess.day >= 0 && roster.has(guess.animal);
const hmac = (key, text) => createHmac('sha256', key).update(text).digest();

function signGuess({ day, animal }) {
    const key = hmac(process.env.JWT_SECRET, 'abs:next-opponent:v1');
    return hmac(key, `next-guess:${day}:${animal}`).toString('base64url');
}

function hasReceipt(guess) {
    if (!validGuess(guess) || typeof guess.receipt !== 'string' || !/^[\w-]{43}$/.test(guess.receipt)) return false;
    return timingSafeEqual(Buffer.from(guess.receipt), Buffer.from(signGuess(guess)));
}

module.exports = { validGuess, signGuess, hasReceipt };
