'use strict';

const { contactIn } = require('../astro/src/lib/contact.mjs');
const { maskBlockedTerms } = require('./moderation');
const list = require('../data/blocked-ja.json');
const { japanese } = require('../astro/src/lib/rare-abroad.mjs');
const letters = new Intl.Segmenter('ja', { granularity: 'grapheme' });

function fits(text) {
    let size = 0;
    for (const _ of letters.segment(text)) if (++size > 80) return false;
    return size > 0;
}

const kana = text => text.normalize('NFKC').replace(/[◯〇●]/g, '○').toLowerCase().replace(/[\p{Cf}\ufe00-\ufe0f]/gu, '')
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const join = text => text.replace(/[\s\p{P}ー〜~・…]+/gu, '');
const squeeze = text => text.replace(/(.)\1+/gu, '$1');

// Keep boundaries for whole words. Protect only the occurrence in a harmless word, never the rest of a comment.
function matcher(fold) {
    const words = values => [...new Set(values.map(value => fold(join(kana(value)))).filter(Boolean))];
    const inside = words(list.inside);
    const alone = new Set(words(list.alone));
    const fine = words(list.fine).sort((a, b) => b.length - a.length);
    const longest = Math.max(0, ...[...alone].map(word => word.length));
    return text => {
        let plain = fold(join(text));
        for (const word of fine) if (plain.includes(word)) plain = plain.replaceAll(word, '\0');
        if (inside.some(word => plain.includes(word))) return true;
        const parts = text.replace(/[ー〜~・]+/gu, '').split(/[\s\p{P}…]+/u).filter(Boolean);
        for (let i = 0; i < parts.length; i++) {
            let part = '';
            for (let j = i; j < parts.length; j++) {
                part = fold(part + parts[j]);
                if (part.length > longest) break;
                if (alone.has(part)) return true;
            }
        }
        return false;
    };
}

const ordinary = matcher(word => word);
const repeated = matcher(squeeze);
function blocked(text) {
    const value = kana(text);
    return ordinary(value) || repeated(value);
}

function contact(text) {
    if (contactIn(text)) return true;
    const raw = kana(text);
    const s = raw.replace(/\s+/g, '');
    // Handles, contact requests and Japanese telephone numbers with kana length marks as separators.
    if (/\bline\b|\bwrite\s+(?:to\s+)?me\b/.test(raw) || /@[\p{L}\p{N}_.]|(?:^|[^a-z])line(?:$|[^a-z]|id)|(?:らいん|いんすた|でぃすこ)(?:id|交換|教え|追加|友達|送って|して|しよ|[:=])|(?:dm|めっせーじ|めーる|連絡|電話)(?:を|して)?(?:して|ください|下さ|ちょうだい|くれ|送って|待って|ほしい|頂戴|しよ)|友達追加|(?:私|僕|俺|わたし|ぼく)に(?:書いて|送って)/u.test(s)) return true;
    if (/(?:^|\D)(?:0|\+81)[\d()ー−‐-]{9,18}/u.test(s) && /(?:^|\D)(?:0|\+81)\d{9,10}(?!\d)/.test(s.replace(/[()ー−‐-]/gu, ''))) return true;
    // Concrete locations. A city alone or a distance in the game is not an address.
    if (/〒\d{3}[-ー]?\d{4}|(?:住所|自宅|家の場所)(?:は|が|[:=])|(?:都|道|府|県|市|区|郡|町|村)[\p{L}\d]{1,24}(?:丁目|番地|番\d+号|[-ー]\d+[-ー]\d+)|\d+丁目\d+番|[\w-]+\.(?:co\.)?jp\b/u.test(s)) return true;
    // A bare number could be a score. Require a child age, grade marker or a named school.
    if (/(?:^|[^\d一二三四五六七八九十])(?:[1-9]|1[0-7]|[一二三四五六七八九]|十[一二三四五六七]?)(?:歳|才|さい)|(?<![最途集問\d])(?:小学?校?|中学?校?|高校?)(?:[1-6一二三四五六])(?![\d点問位個回匹種])|(?:[1-9一二三四五六七八九]|1[0-2])年生/u.test(s)) return true;
    return /[\p{Script=Han}a-zぁ-ん]{2,}(?:小学校|中学校|高等学校|高校|学園)|(?:通っている学校|学校名|僕の学校|私の学校)(?:は|[:=])[\p{L}]/u.test(s);
}

// Only consult the game's existing cached shard on a possible collision. An exact spelling can pass,
// never a near answer, a prefix or a sentence containing one.
function animal(text) {
    const key = japanese(text);
    if (!key || text.length > 48) return false;
    return require('./rare').bookFor(text, null, 'ja').get(key)?.some(row =>
        kana(row.text) === kana(text) || kana(row.animal[0]) === kana(text));
}

function check(value) {
    const text = typeof value === 'string' ? value.replace(/[\r\n\u2028\u2029]+/g, ' ').trim() : '';
    if (!text.replace(/[\s\p{Cf}\p{M}]/gu, '')) return { code: 'empty' };
    if (!fits(text)) return { code: 'long' };
    if (contact(text)) return animal(text) ? { text } : { code: 'contact' };
    if (blocked(text) || maskBlockedTerms(text.normalize('NFKC')) !== text.normalize('NFKC')) return animal(text) ? { text } : { code: 'words' };
    return { text };
}

module.exports = { check, fits, blocked, contact };
