'use strict';

const vip = require('./vip');
const { needsPassword } = require('./one-tap');
const User = require('./models/User');
const { nameQuery } = require('./names');
const { publicName, publicUsername, isNameHidden } = require('./moderation');

async function rawBody(req) {
    if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return Buffer.concat(chunks);
}

async function handleVip(req, res, actor, settings) {
    res.setHeader('Cache-Control', 'private, no-store');
    const passwordFirst = () => res.status(409).json({ success: false, code: 'password_first', error: 'Add a password first.' });
    const send = (data) => res.status(200).json({ success: true, data });
    const fail = (error, status = 400) => res.status(status).json({ success: false, error });
    if (req.method === 'POST') {
        if (req.query.calendar) {
            const user = actor && await User.findById(actor.id).select('vip').lean();
            if (!vip.isVip(user)) return fail('VIP required.', 403);
            const { dayNumber, replay, loadFighters } = require('./extreme');
            const day = req.body?.day;
            if (!Number.isSafeInteger(day) || day < 0 || day >= dayNumber(Date.now())) return fail('Choose a past day.');
            // Reserve a practice day before dealing it. A subsequent daily import
            // cannot promote that replay, even if its request omits the practice flag.
            if (req.body.start === true) {
                await User.updateOne({ _id: actor.id }, { $max: { ['pastScores.' + day]: -1 } });
                return send({});
            }
            const fighters = await loadFighters();
            const played = replay(req.body, fighters);
            if (!played) return fail('Check your picks.');
            // A negative slot ID keeps every replay separate from the daily and random deals.
            const row = require('./extreme').replayRow({ d: day, r: null, p: played.picks }, fighters);
            if (row) {
                row.d = dayNumber(Date.now());
                const attempt = req.body.attempt;
                row.r = Number.isSafeInteger(attempt) && attempt > 0 ? -attempt : -day - 1;
                await require('./extreme-rounds').store(actor.id, new Map([[require('./extreme-record.mjs').rowKey(row), row]]), []);
            }
            await User.updateOne({ _id: actor.id }, { $max: { ['pastScores.' + day]: played.score } });
            return send({ score: played.score });
        }
        if (req.query.take) {
            if (!actor) return fail('Sign in first.', 401);
            const recipient = await User.findById(actor.id);
            if (!recipient) return fail('Sign in first.', 401);
            if (needsPassword(recipient)) return passwordFirst();
            const number = await vip.take(String(req.body?.code || ''), String(actor.id));
            return number ? send({ number }) : fail('That place is unavailable or you already have VIP forever.');
        }
        const event = vip.readEvent(await rawBody(req), req.headers['stripe-signature'], settings.secret);
        if (!event) return fail('Invalid signature');
        const result = await vip.applyEvent(event, settings);
        if (result === 'nobody') return fail('Recipient unavailable', 409);
        if (['month', 'forever', 'friends'].includes(result)) {
            // Only a plan name goes to the counter. Exact counts also live in the payment transaction.
            const { SITE_ORIGIN } = require('./search-contracts');
            await fetch(new URL('/api/tally', process.env.SITE_ORIGIN || SITE_ORIGIN), { method: 'POST', body: 'vip_paid_' + result, signal: AbortSignal.timeout(2000) }).catch(() => {});
        }
        return send({});
    }
    if (req.method !== 'GET') return fail('Method not allowed', 405);
    const { name, plan, first, paid, seats, calendar } = req.query;
    if (paid) {
        const receipt = await vip.receipt(paid);
        return send(receipt ? { number: receipt.number, mine: receipt.owner === String(actor?.id) } : {});
    }
    if (seats) return actor ? send({ seats: await vip.places(String(actor.id)) }) : fail('Sign in first.', 401);
    if (calendar) {
        const user = actor && await User.findById(actor.id).select('vip pastScores economy.extreme.days').lean();
        return vip.isVip(user) ? send({ days: (user.economy?.extreme?.days || []).map(([day, score]) => [day, score]), replays: user.pastScores || {} }) : fail('VIP required.', 403);
    }
    if (name !== undefined && (typeof name !== 'string' || !/^[a-z0-9_]{3,20}$/i.test(name))) return fail('Check the username.');
    const user = name ? await User.findOne(nameQuery(name)) : actor && await User.findById(actor.id);
    if (name && (!user || isNameHidden(user))) return fail('Check the username.', 404);
    if ((plan || req.query.parent) && needsPassword(user)) return passwordFirst();
    if (req.query.parent && !plan) return send({});
    const sales = await vip.salesCount();
    if (plan) {
        if (!name && !user) return fail('Sign in first.', 401);
        const link = vip.checkout(settings, sales, user, plan, first === '1');
        return link ? send({ link }) : fail('The offer has changed. Check it again.', 409);
    }
    // Everybody sees a VIP's number. That somebody had one before is only for themselves.
    const own = user && String(user._id) === String(actor?.id);
    const number = vip.isVip(user) ? user.vip.n : own && user.vipSerial || await vip.nextNumber();
    return send({ offers: vip.offersAt(settings, sales), number, ...(user && {
        player: { name: publicName(user), username: publicUsername(user), animal: user.profileAnimal },
        forever: vip.forever(user)
    }) });
}

module.exports = { handleVip };
