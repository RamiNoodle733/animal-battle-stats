// "Tiere mit N", "animales con N", "animaux en N": the animals of every letter in the languages of Rare Spawn, with the points the game
// gives there (data/rare/abroad/<language>/letters.json). People need them for the game where everybody writes down a town, a river and an
// animal, and for games like ours. The English pages are lib/letters.js.
import fs from 'node:fs';
import path from 'node:path';
import { TONGUES_OF_RARE, fill, rareIn } from './rare-tongues.js';
import { flat, spell } from './rare-abroad.mjs';
import { kindOf } from './rare.mjs';

const WAYS = {
    ru: ['zhivotnye-na-bukvu-', 'zhivotnye-ot-a-do-ya'], tr: ['', 'a-dan-z-ye-hayvanlar', '-ile-baslayan-hayvanlar'],
    nl: ['dieren-met-', 'dieren-van-a-tot-z'], sv: ['djur-pa-', 'djur-fran-a-till-oe'], id: ['hewan-dari-huruf-', 'hewan-dari-a-sampai-z'],
    de: ['tiere-mit-', 'tiere-von-a-bis-z'], es: ['animales-con-', 'animales-de-la-a-a-la-z'], fr: ['animaux-en-', 'animaux-de-a-a-z'],
    it: ['animali-con-la-', 'animali-dalla-a-alla-z'], pl: ['zwierzeta-na-', 'zwierzeta-od-a-do-z'], pt: ['animais-com-', 'animais-de-a-a-z']
};
const MORE = {
    ru: { others: 'Другие животные на букву {L}', photos: 'Авторы фотографий' }, tr: { others: '{L} ile başlayan diğer hayvanlar', photos: 'Fotoğrafları çekenler' },
    nl: { others: 'Andere dieren met de {L}', photos: 'Wie de foto’s heeft gemaakt' }, sv: { others: 'Andra djur på {L}', photos: 'Fotografer' },
    id: { others: 'Hewan lain dari huruf {L}', photos: 'Fotografer' },
    de: { others: 'Andere Tiere mit {L}', photos: 'Wer die Fotos gemacht hat' }, es: { others: 'Otros animales con {L}', photos: 'Quién hizo las fotos' },
    fr: { others: 'Autres animaux en {L}', photos: 'Qui a pris les photos' }, it: { others: 'Altri animali con la {L}', photos: 'Chi ha scattato le foto' },
    pl: { others: 'Inne zwierzęta na {L}', photos: 'Autorzy zdjęć' }, pt: { others: 'Outros animais com {L}', photos: 'Quem tirou as fotos' }
};
const HEADING = { mammals: 'group_mammals', birds: 'group_birds', water: 'group_fish', reptiles: 'group_reptiles', insects: 'group_insects', dinosaurs: 'group_dinos' };
const files = new Map();
const read = (code) => {
    if (!files.has(code)) files.set(code, JSON.parse(fs.readFileSync(path.resolve('data', 'rare', 'abroad', code, 'letters.json'), 'utf8')));
    return files.get(code);
};
const credits = JSON.parse(fs.readFileSync(path.resolve('data', 'rare', 'credits.json'), 'utf8'));

export const TONGUES_OF_LETTERS = TONGUES_OF_RARE.filter((code) => code !== 'ja' && fs.existsSync(path.resolve('data', 'rare', 'abroad', code, 'letters.json')));
export const lettersOf = (code) => Object.keys(read(code));
export const allPath = (code) => `/${code}/${WAYS[code][1]}`;
export const pathOf = (code, letter) => `/${code}/${WAYS[code][0]}${spell(letter)}${WAYS[code][2] || ''}`;
export const headingOf = (code, letter) => rareIn(code).page.letters.h1.replace('{L}', letter.toLocaleUpperCase(code));

export function letterIn(code, letter) {
    const { page: { letters: said, faq }, game, rules, text, values } = rareIn(code);
    const { count, known, uncommon, rare, kinds } = read(code)[letter];
    const show = ([name, looks, photo]) => {
        const points = rules.pointsOf(looks);
        const credit = photo && credits[photo];
        return { name, points, kind: kindOf(points).id, ...(photo && { photo: `/images/rare/${photo}.webp`, credit: { by: credit[0], license: credit[1], href: `https://commons.wikimedia.org/wiki/${encodeURIComponent(credit[2].replace(/ /g, '_'))}` } }) };
    };
    const rows = { known: known.map(show), uncommon: uncommon.map(show), rare: rare.map(show).reverse() };
    const lists = Object.entries(kinds).map(([kind, names]) => ({ kind, names: names.map(show) }));
    const photos = [...rows.known, ...rows.uncommon, ...rows.rare];
    const names = [...new Set([...photos, ...lists.flatMap((list) => list.names)].sort((a, b) => a.points - b.points).map(({ name }) => name))];
    const three = [rows.known[0], rows.uncommon[Math.floor(rows.uncommon.length / 2)], rows.rare[0]].filter(Boolean);
    const [easy, hard] = [photos[0], three.at(-1)];
    const some = [...new Set([...rows.known, ...rows.uncommon, ...photos].map(({ name }) => name))].slice(0, 3);
    const big = letter.toLocaleUpperCase(code);
    const put = (line, more) => fill(line, { ...values, L: big, letter: big, count: names.length, easy: easy.name, easyPoints: easy.points, hard: hard.name, hardPoints: hard.points, some: some.join(', '), ...more });
    return {
        letter, big, count, names, three, photos, cover: photos[0],
        parts: ['rare', 'uncommon', 'known'].map((row) => ({ heading: put(said[row]), note: row === 'rare' ? said.rare_note : null, row: rows[row].filter((one) => !three.includes(one)) })).filter(({ row }) => row.length),
        lists: lists.map(({ kind, names: list }) => ({ heading: put(HEADING[kind] ? said[HEADING[kind]] : MORE[code].others), names: list })),
        heading: put(said.h1), title: put(said.title), description: put(said.description, { count: names.length - some.length }), intro: put(said.intro), party: `${said.party_game}.`,
        where: [faq[1].q, text(faq[1].a)], photosBy: MORE[code].photos,
        box: {
            letter, ask: flat(letter), words: put(said.box), no: put(game.asks.starts[1]), tongue: code,
            say: { know: said.know, go: game.lines.Go, hint: said.hint, play: text(game.lines['Play today’s {n}']), game: text(said.game), offline: game.lines['No connection. Tap {go} again.'].replace('{go}', game.lines.Go) }
        }
    };
}
export function allIn(code) {
    const { page: { letters: said }, count } = rareIn(code);
    const letters = lettersOf(code).map((letter) => letterIn(code, letter));
    const total = count(new Set(letters.flatMap(({ names }) => names)).size);
    return { letters, heading: said.all, title: said.all_title.replace('{count}', total), intro: said.all_intro.replace('{count}', total) };
}
