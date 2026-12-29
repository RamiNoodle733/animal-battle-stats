'use strict';

const crypto = require('node:crypto');
const mongoose = require('mongoose');
const User = require('./models/User');
const { publicName, isNameHidden } = require('./moderation');

const PLANS = ['month', 'forever', 'friends'];
const PLACES = 3;
const MONTH = 30 * 86400000;
function vipSettings(env = process.env) {
    const { PUBLIC_ABS_VIP, ABS_VIP_OFFERS, ABS_VIP_FIRST, ABS_VIP_WEBHOOK_SECRET: secret } = env;
    if (PUBLIC_ABS_VIP !== 'on' || !/^whsec_\w+$/.test(secret) || !/^\d+$/.test(ABS_VIP_FIRST) || !Number.isSafeInteger(Number(ABS_VIP_FIRST))) return null;
    try {
        const offers = JSON.parse(ABS_VIP_OFFERS);
        const links = new Map();
        const urls = new Set();
        const text = (s) => typeof s === 'string' && s.trim().length;
        for (const plan of PLANS) {
            for (const tier of plan === 'month' ? [offers.month] : [offers[plan].first, offers[plan].later]) {
                if (!text(tier.price) || !text(tier.id) || links.has(tier.id) || urls.has(tier.link) || !/^https:\/\/buy\.stripe\.com\/\w+$/.test(tier.link)
                    || (plan === 'friends' && !text(tier.each))) return null;
                links.set(tier.id, plan);
                urls.add(tier.link);
            }
        }
        return { offers, first: Number(ABS_VIP_FIRST), secret, links };
    } catch { return null; }
}

function offersAt({ offers, first }, sales) {
    const left = Math.max(0, first - sales);
    return PLANS.map((plan) => {
        const tier = plan === 'month' ? offers.month : offers[plan][left ? 'first' : 'later'];
        return { plan, price: tier.price, ...(plan === 'friends' && { each: tier.each }), ...(plan !== 'month' && left && { left, first, later: offers[plan].later.price }) };
    });
}

function isVip(user, now = Date.now()) {
    return Boolean(user?.vip?.n && (!user.vip.until || +new Date(user.vip.until) > now));
}
function sign(user) {
    return vipSettings() && isVip(user) ? { vip: true, vipNumber: user.vip.n } : {};
}

function readEvent(raw, header, secret, now = Date.now()) {
    const parts = String(header || '').split(',').map((part) => part.trim().split('='));
    const time = parts.find(([key]) => key === 't')?.[1];
    if (!/^\d+$/.test(time) || Math.abs(now / 1000 - Number(time)) > 300) return null;
    const right = crypto.createHmac('sha256', secret).update(time + '.').update(raw).digest();
    const signed = parts.some(([key, value]) => key === 'v1' && /^[0-9a-f]{64}$/.test(value) && crypto.timingSafeEqual(Buffer.from(value, 'hex'), right));
    try { return signed ? JSON.parse(raw) : null; } catch { return null; }
}

const standing = (sale) => sale.plan && !sale.refunded && (!sale.dispute || sale.dispute === 'won');
const forever = (user) => isVip(user) && !user.vip.until;

// Recompute from the payments that still stand, in payment order, even on a late refund.
function membership(sales, n) {
    let vip;
    for (const sale of sales.filter(standing).sort((a, b) => a.at - b.at || a._id.localeCompare(b._id))) {
        if (vip && !vip.until) break;
        const start = Math.max(+sale.at, +vip?.until || 0);
        vip = { n, since: start > +sale.at ? vip.since : sale.at, until: sale.plan === 'month' ? new Date(start + MONTH) : null,
            plan: sale.plan, payment: sale._id };
    }
    return vip;
}

// All writes for one payment and its beneficiaries commit together. Mongo retries write conflicts
// (including two people taking the last place). The sequence survives refunds and account deletion.
const ledger = () => mongoose.connection.collection('vipSales');
const sequence = () => mongoose.connection.collection('vipSequence');
async function transaction(work) {
    const commit = () => mongoose.connection.transaction(async (session) => {
        const options = { session };
        const collection = ledger();
        const db = {
            sale: (id) => collection.findOne({ _id: id }, options),
            invite: (code) => collection.findOne({ code }, options),
            write: (sale) => collection.replaceOne({ _id: sale._id }, sale, { session, upsert: true }),
            user: (id) => User.findById(id).select('vip vipSerial').session(session).lean(),
            email: (email) => User.findOne({ email }).select('_id').session(session).lean(),
            async increment(key) {
                const result = await sequence().findOneAndUpdate({ _id: key }, { $inc: { n: 1 } }, { session, upsert: true, returnDocument: 'after' });
                return result.n;
            },
            async refresh(id) {
                const user = await db.user(id);
                if (!user) return;
                const sales = await collection.find({ $or: [{ owner: id }, { taken: id }] }, options).toArray();
                const n = user.vipSerial || user.vip?.n || await db.increment('numbers');
                const vip = membership(sales, n);
                await User.updateOne({ _id: id }, { $set: { vipSerial: n, ...(vip && { vip }) }, ...(!vip && { $unset: { vip: 1 } }) }, options);
                return vip;
            }
        };
        return work(db);
    });
    // A simultaneous first upsert can lose the unique _id race without a
    // transient-transaction label. Re-read the committed payment on retry.
    try { return await commit(); } catch (error) {
        if (error.code !== 11000) throw error;
        return commit();
    }
}

async function applyEvent(event, settings, run = transaction) {
    const { type, data } = event;
    const obj = data?.object;
    const payment = obj?.payment_intent;
    if (typeof payment !== 'string' || !payment) return null;
    const paid = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(type);
    const plan = settings.links.get(obj.payment_link);
    const refund = type === 'charge.refunded' && obj.refunded;
    const closed = type === 'charge.dispute.closed' && ['won', 'lost'].includes(obj.status);
    if (paid ? !plan || obj.payment_status !== 'paid' : !refund && !closed && type !== 'charge.dispute.created') return null;
    return run(async (db) => {
        const sale = await db.sale(payment) || { _id: payment, taken: [] };
        if (paid) {
            if (sale.plan) return null;
            const ref = obj.client_reference_id;
            // A designated recipient who disappeared must never turn into a gift to the payer.
            if (ref && !/^[a-f\d]{24}$/i.test(ref)) return 'nobody';
            const buyer = ref ? await db.user(ref)
                : obj.customer_details?.email && await db.email(String(obj.customer_details.email).trim().toLowerCase());
            if (!buyer) return 'nobody';
            Object.assign(sale, { owner: String(buyer._id), plan, checkout: obj.id, at: new Date((event.created || obj.created || Math.floor(Date.now() / 1000)) * 1000) });
            if (plan === 'friends') sale.code = crypto.randomBytes(24).toString('hex');
            sale.sequence = await db.increment('sales');
            await db.increment('paid_' + plan);
        } else if (refund) sale.refunded = true;
        else if (closed) sale.dispute = obj.status;
        else if (!sale.dispute) sale.dispute = 'open';
        else return null;
        await db.write(sale);
        for (const id of [sale.owner, ...sale.taken]) if (id) await db.refresh(id);
        return paid ? plan : standing(sale) ? 'returned' : 'taken';
    });
}

async function take(code, id, run = transaction) {
    if (!/^[a-f0-9]{48}$/.test(code)) return null;
    return run(async (db) => {
        const sale = await db.invite(code);
        if (!sale || !standing(sale) || sale.plan !== 'friends' || sale.owner === id || sale.taken.length >= PLACES || sale.taken.includes(id)) return null;
        const user = await db.user(id);
        if (!user || forever(user)) return null;
        sale.taken.push(id);
        await db.write(sale);
        return (await db.refresh(id)).n;
    });
}

// The owner gives somebody VIP forever, for free. It's a row like a payment's, so it stays whenever the payments are
// added up again, but never a sale: the count of sales, the early places and the paid plans stay as they are.
const GIFT = 'gift-';
// What the owner can do for an account: give it, or take such a gift back. A paid membership is never touched.
const giftFor = (user) => String(user?.vip?.payment).startsWith(GIFT) ? 'back' : forever(user) ? null : 'give';
async function give(id, by, on = true, run = transaction) {
    return run(async (db) => {
        const user = await db.user(id);
        if (!user || giftFor(user) !== (on ? 'give' : 'back')) return false;
        const owner = String(user._id);
        const row = on ? { owner, plan: 'forever', taken: [], by, at: new Date() } : { ...await db.sale(GIFT + owner), refunded: true };
        await db.write({ ...row, _id: GIFT + owner });
        await db.refresh(owner);
        return true;
    });
}

async function places(id) {
    const sales = await ledger().find({ owner: id, plan: 'friends' }).toArray();
    return Promise.all(sales.filter(standing).map(async ({ code, taken }) => ({
        code, left: PLACES - taken.length,
        names: await Promise.all(taken.map(async (who) => {
            const user = who && await User.findById(who);
            return user && !isNameHidden(user) ? publicName(user) : 'Place taken';
        }))
    })));
}

async function forget(id) {
    await ledger().updateMany({ owner: id }, { $unset: { owner: 1, code: 1 } });
    await ledger().updateMany({ taken: id }, { $set: { 'taken.$[seat]': null } }, { arrayFilters: [{ seat: id }] });
}

async function salesCount() {
    return (await sequence().findOne({ _id: 'sales' }))?.n || 0;
}

// What the next VIP will be called.
async function nextNumber() {
    return ((await sequence().findOne({ _id: 'numbers' }))?.n || 0) + 1;
}

function checkout(settings, sales, user, plan, first) {
    if (!user || !PLANS.includes(plan) || forever(user)) return null;
    const early = sales < settings.first;
    if (plan !== 'month' && first !== early) return null;
    const offer = settings.offers[plan];
    const tier = plan === 'month' ? offer : offer[early ? 'first' : 'later'];
    return tier.link + '?client_reference_id=' + user._id;
}

async function receipt(checkoutId) {
    if (!/^cs_\w+$/.test(checkoutId)) return null;
    const sale = await ledger().findOne({ checkout: checkoutId });
    if (!sale?.owner || !standing(sale)) return null;
    const user = await User.findById(sale.owner).select('vip').lean();
    return isVip(user) ? { number: user.vip.n, owner: sale.owner } : null;
}

module.exports = { vipSettings, isVip, sign, readEvent, applyEvent, membership, offersAt, checkout, forever, salesCount, nextNumber, take, give, giftFor, places, receipt, forget };
