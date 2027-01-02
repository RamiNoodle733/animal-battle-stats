'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const animals = require('../scripts/more-animals/list.json').concat(require('../scripts/more-animals/profiles/J/list.json'));
const finder = import('../astro/src/lib/tongue-finder.mjs');

// Reviewed matches in roster order. International breeds and shared common names
// (including e.g. French "rat") are legitimate even when spelled exactly as in English.
const shared = {
    de: 'dobermann golden-retriever olinguito cane-corso dugong chihuahua shih-tzu ragdoll shiba-inu nutria australian-cattle-dog border-collie beagle lemur galago tilapia barramundi lemming krill vaquita termite sardine ibis skink guppy margay wahoo numbat onager banteng zander oncilla muskellunge siamang argali degu arowana drill nyala indri tamandua pacu medaka ayu'.split(' '),
    es: 'golden-retriever olinguito cane-corso chihuahua shih-tzu ragdoll shiba-inu border-collie beagle pug coral tilapia barramundi lemming aye-aye vicuna ibis guppy margay numbat banteng oncilla siamang gelada indri'.split(' '),
    fr: 'dobermann golden-retriever olinguito pigeon cane-corso tardigrade dugong chihuahua rat shih-tzu ragdoll shiba-inu border-collie beagle scorpion british-shorthair cardinal galago tilapia barramundi lemming krill vaquita termite pika aye-aye kinkajou dik-dik tarsier sardine scottish-fold ibis bandicoot chamois springbok guppy margay turbot numbat agouti banteng siamang pademelon oscar argali arowana kodkod drill addax nyala indri tamandua pacu discus'.split(' '),
    it: 'dobermann golden-retriever olinguito cane-corso tuatara chihuahua shih-tzu echidna ragdoll shiba-inu nutria border-collie beagle british-shorthair tilapia barramundi lemming krill vaquita termite pika aye-aye dik-dik scottish-fold ibis bandicoot springbok guppy margay wahoo banteng oncilla pademelon gelada argali arowana kodkod nyala indri tamandua pacu'.split(' '),
    pl: 'golden-retriever olinguito cane-corso chihuahua shih-tzu ragdoll shiba-inu nutria border-collie beagle lemur galago tilapia barramundi dik-dik halibut ibis springbok turbot siamang pademelon argali arowana tamandua'.split(' '),
    pt: 'golden-retriever olinguito cane-corso tuatara chihuahua shih-tzu ragdoll shiba-inu border-collie beagle poodle pug coral barramundi krill vaquita pika dik-dik scottish-fold numbat banteng pademelon gelada argali degu indri pacu medaka'.split(' '),
    ru: [],
    ja: [],
};

const slugs = animals.map(({ slug }) => slug);
const scientific = new Set(animals.map(({ species }) => species.toLowerCase()));
const englishNames = new Map(animals.map(({ slug, name }) => [slug, name]));
const taxon = /(?:idae|inae|oidea|iformes|ptera|mycetes)$|^(?:anura|testudines|chiroptera|teuthida|carnivora|heterocera|anthophila|strigiformes|diplopoda|cirripedia|lacertilia|primates|rodentia|mammalia|aves|reptilia)$/iu;
const scripts = {
    ru: /^[А-Яа-яЁё -]+$/u,
    ja: /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}々ー・]+$/u,
};

for (const [code, expected] of Object.entries(shared)) {
    test(code + ': 733 local names and typed variants, including the original roster', async (t) => {
        const { folded, kana, makeTongue } = await finder;
        const original = require('../data/tongues/' + code + '.json');
        const more = require('../data/tongues/more/' + code + '.json');
        assert.equal(slugs.length, 733);
        assert.deepEqual(Object.keys(more), slugs);
        const names = { ...original.names };
        const owners = new Map();
        const key = word => kana(folded(word)).replaceAll(' ', '');
        for (const [slug, { name, also = [] }] of Object.entries(names)) {
            for (const word of [name, ...also]) owners.set(key(word), slug);
        }

        const matches = [];
        for (const { slug, name: english } of animals) {
            assert.ok(!Object.hasOwn(names, slug), slug);
            const entry = more[slug];
            assert.deepEqual(Object.keys(entry).sort(), ['name', 'others'], slug);
            const { name, others } = entry;
            assert.ok(Array.isArray(others) && others.length <= 5, slug);
            const seen = new Set();
            for (const word of [name, ...others]) {
                assert.equal(typeof word, 'string', slug);
                const label = slug + ': ' + word;
                const typed = key(word);
                assert.ok(typed && word.trim() === word && !seen.has(word.toLowerCase()), label);
                seen.add(word.toLowerCase());
                assert.match(word, scripts[code] || /^[\p{Script=Latin} ’'-]+$/u, label);
                assert.ok(!scientific.has(word.toLowerCase()), label);
                assert.doesNotMatch(word, taxon, label);
                // Kana readings for the same animal deliberately collapse to one key.
                const owner = owners.get(typed);
                assert.ok(!owner || owner === slug, label + ' already assigned to ' + owner);
                owners.set(typed, slug);
            }
            if (name.toLowerCase() === english.toLowerCase()) matches.push(slug);
            names[slug] = { name, also: others };
        }
        t.diagnostic('Same as English: ' + (matches.join(', ') || 'none'));
        assert.deepEqual(matches, expected);

        // Exercise the actual dictionary, including its German adjective and umlaut forms.
        const roster = Object.keys(names).map((s, r) => ({ s, r, n: names[s].name, en: englishNames.get(s) || s.replaceAll('-', ' ') }));
        const { words, lookUp, find } = makeTongue(roster, { ...original, names }, code);
        for (const [slug, { name, others }] of Object.entries(more)) {
            assert.equal(lookUp(name).sure?.s, slug, name + ' in the picker');
            assert.equal(find(name)?.slug, slug, name + ' in chat');
            for (const word of [name, ...others]) {
                assert.equal(words.get(key(word))?.slug, slug, word);
            }
        }
    });
}

test('the Japanese games recognize the supplied spellings and reject an unrelated word', async () => {
    const { makeTongue } = await finder;
    const { translated } = require('../astro/src/pages/data/animals-more-[code].json.js');
    const book = require('../data/tongues/ja.json'), names = require('../data/tongues/more/ja.json');
    const base = Object.entries(book.names).map(([s, { name }], r) => ({ s, r, n: name, en: s }));
    const extra = translated(require('../data/more-animals.json'), names, 'ja').map(a => ({ ...a, r: 1000 }));
    const { lookUp } = makeTongue(base.concat(extra), book, 'ja');
    for (const { slug, ja } of require('../scripts/more-animals/profiles/J/list.json')) {
        assert.deepEqual([names[slug].name, ...names[slug].others], ja);
        if (extra.some(a => a.s === slug)) for (const word of ja) assert.equal(lookUp(word).sure?.s, slug, word);
    }
    for (const [slug, word] of Object.entries({
        'finless-porpoise': 'スナメリ', 'golden-snub-nosed-monkey': 'キンシコウ', 'skipjack-tuna': 'カツオ',
        'frilled-shark': 'ラブカ', 'firefly-squid': 'ホタルイカ'
    })) {
        assert.equal(names[slug].name, word);
        assert.equal(lookUp(word).sure?.s, extra.some(a => a.s === slug) ? slug : undefined, word);
    }
    assert.deepEqual(lookUp('カツオムシ').found, []);
});
