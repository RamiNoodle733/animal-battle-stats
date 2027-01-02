// node scripts/ja-said.mjs 11 [--from file.json]
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { questionsOn } from '../astro/src/lib/rare-day.mjs';
import { makeTongue } from '../astro/src/lib/rare-abroad.mjs';
import { saidName } from '../astro/src/lib/quiet-guest.mjs';
import { SERVER } from '../data/quiet-guests.mjs';
import game from '../data/rare/abroad/ja/game.json' with { type: 'json' };
import { BAD } from './rare-abroad/shown.mjs';

async function get(day, file) {
    if (file) return JSON.parse(readFileSync(file, 'utf8'));
    let reply = await fetch('https://animalbattlestats.com/api/tally?said=' + day);
    // While the counter is closed for the day, our own server holds what came in since.
    if (reply.status === 429) reply = await fetch(SERVER + '/api/tally?said=' + day);
    if (!reply.ok) throw new Error(`Day ${day}: HTTP ${reply.status}. Answers are available after midnight in Japan.`);
    return reply.json();
}

// Open exactly the pages the game would open. The count accepts spellings, the game decides what they mean.
const rules = makeTongue('ja', game, game.count);
const folder = new URL('../data/rare/abroad/ja/names/', import.meta.url);
const files = new Set(readdirSync(folder)), pages = new Map();
function page(key) {
    const name = key + '.json';
    if (!pages.has(name)) pages.set(name, files.has(name) ? JSON.parse(readFileSync(new URL(name, folder), 'utf8')) : { animals: [], names: [] });
    return pages.get(name);
}
function question(id, counts, rounds) {
    const animals = new Map();
    let answered = 0;
    for (const [word, count] of Object.entries(counts)) {
        if (!word || !saidName(word) || !Number.isInteger(count) || count <= 0) continue;
        const book = rules.bookOf(...rules.filesFor(word, id).map(page));
        const got = rules.judge(id, word, book);
        if (got.is !== 'yes') continue;
        const { name, looks } = got;
        answered += count;
        animals.set(name, { name, count: (animals.get(name)?.count || 0) + count, looks: looks || 0 });
    }
    if (answered > rounds) throw new Error('More answers than rounds for ' + id);
    const ranked = [...animals.values()].sort((a, b) => b.count - a.count || b.looks - a.looks || a.name.localeCompare(b.name, 'ja'));
    // Names excluded from the game's public examples still belong in the denominator.
    const show = animal => !BAD.ja.test(animal.name);
    const top = ranked.slice(0, 3).map(animal => ({
        name: show(animal) ? animal.name : '掲載なし', count: animal.count, percent: Math.round(animal.count * 100 / answered)
    }));
    const once = ranked.filter(animal => animal.count === 1 && show(animal)).slice(0, 5).map(animal => animal.name);
    return { id, question: rules.askOf(id)[0], answered, different: animals.size, top, once };
}

const share = ({ name, percent }) => name + ' ' + (percent || '<1') + '%';
// Keep the whole question in the report. On X drop examples before など and the explanation after the question.
function label(question) {
    return question.split('。')[0].replace(/[「」]/g, '').split('か、')
        .map(part => part.replace(/^.*など[の、]?/, '').replace(/の仲間$/, '')).join('か');
}
const weight = text => text.replace(/[^\x00-\x7f]/gu, 'xx').length;
export async function main([value, flag, file, ...rest], cache = '.cache', log = console.log) {
    const day = Number(value);
    if (!Number.isSafeInteger(day) || day < game.plan.first || (flag !== undefined && (flag !== '--from' || !file || rest.length))) {
        throw new Error('Usage: node scripts/ja-said.mjs <game day> [--from file.json]');
    }
    const data = await get(day, file);
    const { rounds, said } = data;
    const ids = questionsOn(day, game.plan);
    if (data.day !== day || !Number.isInteger(rounds) || rounds < 0 || rounds > 6000 || !Array.isArray(said) || said.length !== ids.length) {
        throw new Error('Invalid tally or wrong day');
    }
    const questions = ids.map((id, i) => question(id, said[i], rounds));
    log(`抽出した${rounds}ラウンドを集計（割合は各問の有効回答のうち）`);
    for (const { question, answered, different, top, once } of questions) {
        log(`${question}（回答あり：${answered}ラウンド、${different}種類）`);
        log('上位：' + (top.map(share).join('、') || 'なし'));
        log('集計内で1回：' + (once.join('、') || 'なし'));
    }
    let post = '';
    if (rounds < 100) log('集計が100ラウンド未満のため、投稿文はありません。');
    else {
        const lines = questions.map(({ question, top }) => label(question) + '：' + (top.length ? share(top[0]) : '回答なし'));
        post = [`昨日の7問、みんなの答え（抽出した${rounds}ラウンド）`, ...lines].join('\n');
        if (weight(post) > 280) post = post.replace(/(で始まる|が入る|で終わる)動物：/g, '$1：');
        if (weight(post) > 280) log('長い動物名があるため、投稿前に文字数を確認してください。');
        log('\n' + post);
    }
    mkdirSync(cache, { recursive: true });
    writeFileSync(`${cache}/ja-said-${day}.json`, JSON.stringify({ day, rounds, questions, post }, null, 2) + '\n');
}
if (import.meta.main) await main(process.argv.slice(2));
