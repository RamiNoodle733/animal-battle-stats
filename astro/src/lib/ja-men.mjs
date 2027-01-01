import { gradeFor, healthLeft, pointsFor, shuffled, totalOf } from './extreme-diff.mjs';

export const LIMIT = 999999;
export const FIRST = ['gorilla', 'african-lion', 'kangaroo', 'hippopotamus', 'african-elephant'];
export const digits = value => value.replace(/[０-９]/g, c => String(c.charCodeAt(0) - 0xff10)).replace(/\D/g, '').replace(/^0+/, '').slice(0, 6);
export const number = n => n.toLocaleString('ja-JP');

// Reserve the openers and the biggest opponents before dealing the middle three.
// Every 35 fights everyone has appeared once, including the fixed first five on the first pass.
export function* rounds(pool) {
    yield FIRST.map(slug => pool.find(a => a.s === slug));
    let bag = pool.filter(a => !FIRST.includes(a.s));
    const mix = list => shuffled(list, String(Math.random()));
    for (;;) {
        const count = bag.length / FIRST.length;
        const deck = mix(bag);
        const easy = deck.filter(a => a.need < 20).slice(0, count);
        const huge = mix([...deck].sort((a, b) => b.need - a.need).slice(0, count));
        const middle = deck.filter(a => !easy.includes(a) && !huge.includes(a));
        for (let i = 0; i < count; i++) yield [easy[i], ...middle.slice(i * 3, i * 3 + 3), huge[i]];
        bag = pool;
    }
}

export function score(animal, pick) {
    const { need, starts } = animal;
    const below = starts.findIndex(first => first > pick);
    const percent = below < 0 ? starts.length : below;
    const won = pick >= need; // A rounded draw isn't a win.
    const hp = healthLeft(won ? percent : 100 - percent);
    const points = !won ? 0 : pick === need ? 100 : pointsFor(hp);
    return { animal, pick, percent, hp, points, end: won ? 'win' : 'loss', grade: won ? gradeFor(hp) : 'loss' };
}

const signs = { extreme: '🟩', high: '🟨', mid: '🟧', low: '🟥', no: '🟥', loss: '⬛' };
export function post(results) {
    const miss = ({ pick, animal }) => Math.max(pick / animal.need, animal.need / pick);
    const { pick, animal } = results.reduce((a, b) => miss(a) >= miss(b) ? a : b);
    const line = pick === animal.need ? '5回とも、ぴったりでした。'
        : animal.n + 'に' + number(pick) + (pick < animal.need ? '人で行きました。' : '人呼びました。');
    return ['何人必要？ ' + totalOf(results) + '点（500点満点）', results.map(r => signs[r.grade]).join(''), line].join('\n');
}

const replies = {
    one: [['1人？', 'お連れ様は？', '待とうか。'], ['次は誘って。', 'お疲れさま。', '帰りも1人？']],
    few: [['全員いる？', '現地集合？', '後ろは？'], ['もう少し呼ぶ？', '次、何人で来る？', '出直そうか。']],
    close: [['数えた？', 'その人数で？', 'ちょっと待って。'], ['もう一回数えて。', '今の、見た？', '少し休もう。']],
    many: [['並んで。', '多くない？', '話し合おう。'], ['解散していいよ。', '点呼する？', '帰り、どうするの？']]
};

export function remarks({ pick, animal: { need } }) {
    const group = pick === 1 ? 'one' : pick * 10 < need * 7 ? 'few' : pick > need * 2 ? 'many' : 'close';
    return replies[group].map(lines => lines[Math.floor(Math.random() * lines.length)]);
}
