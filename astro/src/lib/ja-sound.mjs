// A name 初耳アニマル's book doesn't have may be an animal by its sound: an English or a Latin name in katakana, or another spelling.
// サイドワインダー is ヨコバイガラガラ, スピノサウラス is スピノサウルス, and ウンボニア (Umbonia) is a genus of its own. The page and the server both ask
// here, so a round counts the same on both. The names stand in 256 small files, data/rare/abroad/ja/sound/<00 to ff>.json
// (scripts/rare-abroad/sound.mjs), and one of them is read for a name.

// One sound key for a Latin name and for what a Japanese player types for it, so that the usual ways to write it in katakana all meet:
// ティラノサウルス, ティランノサウルス and チラノサウルス have the same one.
const K = { ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o', カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko', ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go', サ: 'sa', シ: 'si', ス: 'su', セ: 'se', ソ: 'so', ザ: 'za', ジ: 'zi', ズ: 'zu', ゼ: 'ze', ゾ: 'zo', タ: 'ta', チ: 'ti', ツ: 'tu', テ: 'te', ト: 'to', ダ: 'da', ヂ: 'zi', ヅ: 'zu', デ: 'de', ド: 'do', ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no', ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho', バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo', パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po', マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo', ヤ: 'ya', ユ: 'yu', ヨ: 'yo', ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro', ワ: 'wa', ヰ: 'i', ヱ: 'e', ヲ: 'o', ン: 'N', ヴ: 'bu',
  ティ: 'ti', ディ: 'zi', トゥ: 'tu', ドゥ: 'zu', テュ: 'tu', デュ: 'zu', ファ: 'fa', フィ: 'fi', フェ: 'fe', フォ: 'fo', フュ: 'fu', ヴァ: 'ba', ヴィ: 'bi', ヴェ: 'be', ヴォ: 'bo', ヴュ: 'bu', ツァ: 'tua', ツィ: 'tui', ツェ: 'tue', ツォ: 'tuo', シェ: 'sye', ジェ: 'zye', チェ: 'tye', ウィ: 'ui', ウェ: 'ue', ウォ: 'uo', クァ: 'kua', クィ: 'kui', クェ: 'kue', クォ: 'kuo', グァ: 'gua', スィ: 'si', ズィ: 'zi', イェ: 'ye' };
for (const [a, c] of Object.entries({ キ: 'k', ギ: 'g', シ: 's', ジ: 'z', チ: 't', ニ: 'n', ヒ: 'h', ビ: 'b', ピ: 'p', ミ: 'm', リ: 'r' })) for (const [s, v] of [['ャ', 'ya'], ['ュ', 'yu'], ['ョ', 'yo']]) K[a + s] = c + v;
// What both sides have in common in the end. The keys in the lists were made with exactly this, so it may only change together with them.
const even = (k) => k.replace(/N(?=[nm])/g, '').replace(/mu(?=[pbf])/g, 'N').replace(/([aiueo])\1+/g, '$1').replace(/[ao]e/g, 'e').replace(/^eu/, 'yu').replace(/^u(?=[aeio])/, 'w').replace(/i(?=y[aou])/g, '').replace(/y(?=[aou])/g, 'i').replace(/^i(?=[aou])/, 'y').replace(/ii/g, 'i').replace(/([tz])iu/g, '$1u').replace(/ki(?=s[aeou])/g, 'ku').replace(/Ngu$/, 'N').replace(/k(?=[ei])/g, 's').replace(/asu$/, 'usu').replace(/ra?pu?ta$/, 'raputoru').replace(/tosu$/, 'tusu').replace(/dosu$/, 'zusu');
const spelled = (typed) => {
    const w = typed.normalize('NFKC').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[・\s=＝-]/g, '').replace(/[ーッ]/g, '');
    let k = '';
    for (let i = 0; i < w.length; i++) {
        const two = K[w.slice(i, i + 2)];
        if (two && 'ァィゥェォャュョ'.includes(w[i + 1])) { k += two; i++; }
        else if (K[w[i]]) k += K[w[i]];
        else return '';
    } return k;
};
export const keyOfKana = (typed) => even(spelled(typed));

export function boxOf(key) {
    let sum = 0;
    for (const letter of key) sum = (sum * 31 + letter.charCodeAt(0)) % 65536;
    return (sum % 256).toString(16).padStart(2, '0');
}
// The file a typed name may stand in, or '' when it's no kana or too short to tell.
export const soundBox = (typed) => { const key = keyOfKana(typed); return key.length >= 6 ? boxOf(key) : ''; };

// { name }: an animal of our book. { latin, groups }: a genus or a species we don't have. null: no animal we know of.
export function soundOf(typed, { ways = {}, latin = {} }) {
    const key = keyOfKana(typed);
    if (Object.hasOwn(ways, key)) return { name: ways[key] };
    if (!Object.hasOwn(latin, key)) return null;
    const [name, groups = ''] = latin[key].split(' ');
    return { latin: name.replace(/_/g, ' '), groups };
}

// What rules.judge() says to such a name, or null. rows: what the book has by found.name. An animal we don't have pays the full distance
// and keeps the spelling somebody typed. hiddenId is the book's or the Latin name then, so two spellings of one animal count once.
export function judgeSound(id, typed, rules, found, rows) {
    if (found.name && rules.isPig(found.name)) return { is: 'pig' };
    const text = rules.writtenKana(typed);
    const animals = found.name ? (rows || []).map(({ animal }) => animal) : [[text, null, 0, found.groups]];
    if (!text || !animals.length) return null;
    const got = rules.judge(id, typed, new Map([[rules.clean(typed), animals.map((animal) => ({ text, animal }))]]));
    return got.is !== 'yes' ? got : { ...got, ...(found.latin && { latin: found.latin }), ...(got.name === text && { hiddenId: found.latin || animals[0][0] }) };
}
