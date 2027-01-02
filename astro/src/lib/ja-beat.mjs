import { shuffled } from './extreme-diff.mjs';

const greetings = {
    goose: '目、そらした？', raccoon: '手、洗った？', koala: '寝ていい？', capybara: '座っていい？',
    'red-panda': '両手、上げる？', kangaroo: '足はあり？', chimpanzee: '手加減する？', 'gray-wolf': 'ひとりで来たの？',
    'giant-panda': 'クマだよ。', gorilla: 'ゆっくり考えて。', 'grizzly-bear': '本当に素手？', 'african-elephant': 'もう少し下？'
};
export const FIRST = Object.keys(greetings);
const others = ['こっち見て。', 'どうする？', '準備、いい？', '距離、これでいい？', '先にどうぞ。', '決めた？'];
const replies = [
    ['気がするだけ。', 'その自信。', '本気？', 'もう一度言って。', 'ちょっと待って。', '強気だね。'],
    ['…まあね。', 'ですよね。', '認めます。', 'うん。', '異議なし。', 'よく見てる。'],
    ['賢い。', '同感です。', '握手で。', '平和が一番。', '話が早い。', 'それでいこう。'],
    ['え、いいの？', '私に？', '意外。', '遠慮した？', '優しいね。', 'もう少し考える？']
];
const pick = list => list[Math.floor(Math.random() * list.length)];
export const greeting = s => greetings[s] || pick(others);
export const reply = ({ animal, yes }) => pick(replies[(yes ? 0 : 2) + Number(animal.wins > 50)]);

// The 84 eligible animals make seven whole hands. Spread the easy ones and the
// zeroes separately, saving the previous hand for later in the next shuffle.
export function* rounds(pool) {
    let last = FIRST.map(s => pool.find(a => a.s === s));
    yield last;
    let bag = pool.filter(a => !last.includes(a));
    for (;;) {
        const count = bag.length / FIRST.length;
        const deck = shuffled(bag, String(Math.random())).sort((a, b) => last.includes(a) - last.includes(b));
        const easy = deck.filter(a => a.wins > 50);
        const hard = deck.filter(a => a.wins < 50 && a.wins);
        const zero = deck.filter(a => !a.wins);
        for (let left = count; left > 0; left--) {
            const hand = [...easy.splice(0, Math.ceil(easy.length / left)), ...zero.splice(0, Math.ceil(zero.length / left))];
            hand.push(...hard.splice(0, FIRST.length - hand.length));
            last = hand.sort((a, b) => b.wins - a.wins);
            yield last;
        }
        bag = pool;
    }
}

const levels = [
    [0, '慎重派', 'その距離でお願いします。'],
    [20, '控えめ', '少しだけ前のめり。'],
    [35, '強気', '一歩、前へ？'],
    [55, '要注意', '車から降りないでください。'],
    [75, '大胆', 'まずは深呼吸。'],
    [99, '自信満々', '気がしただけ。'],
    [100, '全開', 'もう一度、全員見て。']
];
export const tooBrave = ({ animal, yes }) => yes && animal.wins < 50;
export const bucket = percent => Math.floor(percent / 10) * 10;
export function score(results) {
    const hard = results.filter(r => r.animal.wins < 50).length;
    const over = results.filter(tooBrave).length;
    const percent = hard ? Math.round(100 * over / hard) : 0;
    const [, stamp, line] = levels.find(([max]) => percent <= max);
    return { hard, over, percent, stamp, line };
}

// Lower human odds first. At equal odds put the heavier animal first.
export const bravest = results => results.filter(r => r.yes).map(r => r.animal).sort((a, b) => a.wins - b.wins || b.kg - a.kg);
export function post(results, above) {
    const { percent } = score(results);
    const names = bravest(results).slice(0, 3);
    // Nobody can be above 100%.
    const title = '勝てる気がする。 過信度' + percent + '%' + (above ? '\n自分より過信している人は、100人中' + above + '人。' : '');
    if (!names.length) return title + '\n全員に「無理」と答えました。';
    const wins = names.reduce((sum, a) => sum + a.wins, 0);
    return [title, '素手で勝てる気がした動物：' + names.map(a => a.n).join('、') + (names.length === 1 ? 'だけ。' : ''),
        '100回ずつ戦った結果：' + wins + '勝' + (100 * names.length - wins) + '敗'].join('\n');
}

// Only completed rounds, never the duplicate hourly counts. null: too few to say anything.
export function comparison(days, percent) {
    let total = 0, above = 0;
    for (const counts of Object.values(days)) {
        for (let p = 0; p <= 100; p += 10) {
            const n = counts['ja_beat_p' + p] ?? 0;
            if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid tally');
            total += n;
            if (p > bucket(percent)) above += n;
        }
    }
    return total < 50 ? null : Math.round(100 * above / total);
}
