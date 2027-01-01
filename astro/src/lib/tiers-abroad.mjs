// The tier list of all animals in eight more languages: /pt/tier-list, /es/tier-list and so on (pages/[tongue]/tier-list.astro).
// People look for it in their own words ("tier list animais", "тир лист животных") and used to land on the English one.
// The animals' names come from data/tongues, their order and their numbers from the model. Here are only the words around them.
// {n} is how many animals there are, {top} the first three, {order} the first five with their numbers, {stats} the six
// ratings, {S} to {D} what each tier starts at. test/tiers-abroad.test.js reads all of it.
export const TIER_WORDS = {
    es: {
        title: 'Tier list de animales: {n} animales por su fuerza, de S a F',
        description: '{n} animales reales ordenados por su fuerza en una pelea, de la S a la F. Arriba: {top}. Toca uno y di quién le gana por poco.',
        heading: 'Tier list de animales',
        lead: '{n} animales reales, de la S a la F, según su fuerza en una pelea. Toca uno: ¿quién le gana, pero por muy poco?',
        tiers: ['Cima', 'Élite', 'Fuerte', 'Normal', 'Flojo', 'Merienda'],
        other: 'o escribe otro animal',
        how: [
            ['¿Cuál es el animal más fuerte del mundo?', 'Según nuestras notas, el orden es este: {order}.'],
            ['¿Cómo está hecha la lista?', 'Cada animal tiene seis notas de 0 a 100: {stats}. De ellas sale su fuerza. Con {S} o más está en la S, con {A} en la A, con {B} en la B, con {C} en la C y con {D} en la D.'],
            ['¿Cuenta el tamaño?', 'Sí. Una hormiga puede ser fortísima para su tamaño y aun así perder contra un lobo. Por eso los animales pequeños están abajo.']
        ]
    },
    de: {
        title: 'Tier List der Tiere: {n} Tiere nach Stärke, von S bis F',
        description: '{n} echte Tiere nach ihrer Stärke im Kampf, von S bis F. Ganz oben: {top}. Tipp eins an und sag, wer es ganz knapp schlägt.',
        heading: 'Tier List der Tiere',
        lead: '{n} echte Tiere von S bis F, nach ihrer Stärke im Kampf. Tipp eins an: Wer schlägt es, aber nur ganz knapp?',
        tiers: ['Spitze', 'Elite', 'Stark', 'Normal', 'Schwach', 'Snack'],
        other: 'oder gib ein anderes Tier ein',
        how: [
            ['Was ist das stärkste Tier der Welt?', 'Nach unseren Werten ist das die Reihenfolge: {order}.'],
            ['Wie entsteht die Liste?', 'Jedes Tier hat sechs Werte von 0 bis 100: {stats}. Daraus ergibt sich seine Stärke. Ab {S} steht es in S, ab {A} in A, ab {B} in B, ab {C} in C und ab {D} in D.'],
            ['Zählt die Größe?', 'Ja. Eine Ameise kann für ihre Größe enorm stark sein und trotzdem gegen einen Wolf verlieren. Darum stehen kleine Tiere weit unten.']
        ]
    },
    fr: {
        title: 'Tier list des animaux : {n} animaux par force, de S à F',
        description: '{n} vrais animaux classés par force au combat, de S à F. Tout en haut : {top}. Touche-en un et trouve qui le bat de justesse.',
        heading: 'Tier list des animaux',
        lead: '{n} vrais animaux, de S à F, selon leur force au combat. Touche l’un d’eux : qui le bat, mais de justesse ?',
        tiers: ['Sommet', 'Élite', 'Fort', 'Moyen', 'Faible', 'Goûter'],
        other: 'ou écris un autre animal',
        how: [
            ['Quel est l’animal le plus fort du monde ?', 'D’après nos notes, l’ordre est le suivant : {order}.'],
            ['Comment la liste est-elle faite ?', 'Chaque animal a six notes de 0 à 100 : {stats}. Elles donnent sa force. À partir de {S} il est en S, de {A} en A, de {B} en B, de {C} en C et de {D} en D.'],
            ['Est-ce que la taille compte ?', 'Oui. Une fourmi peut être très forte pour sa taille et perdre quand même contre un loup. C’est pour ça que les petits animaux sont en bas.']
        ]
    },
    it: {
        title: 'Tier list degli animali: {n} in ordine di forza, da S a F',
        description: '{n} animali veri in ordine di forza in combattimento, da S a F. In cima: {top}. Toccane uno e trova chi lo batte per un soffio.',
        heading: 'Tier list degli animali',
        lead: '{n} animali veri, dalla S alla F, in base alla forza in combattimento. Toccane uno: chi lo batte, ma per un soffio?',
        tiers: ['Cima', 'Élite', 'Forte', 'Medio', 'Debole', 'Spuntino'],
        other: 'o scrivi un altro animale',
        how: [
            ['Qual è l’animale più forte del mondo?', 'Secondo i nostri voti l’ordine è questo: {order}.'],
            ['Come è fatta la lista?', 'Ogni animale ha sei voti da 0 a 100: {stats}. Da qui esce la sua forza. Da {S} in su è in S, da {A} in A, da {B} in B, da {C} in C e da {D} in D.'],
            ['Conta la grandezza?', 'Sì. Una formica può essere fortissima per la sua grandezza e perdere lo stesso contro un lupo. Per questo gli animali piccoli stanno in basso.']
        ]
    },
    pl: {
        title: 'Tier lista zwierząt: {n} zwierząt według siły, od S do F',
        description: '{n} prawdziwych zwierząt według siły w walce, od S do F. Na samej górze: {top}. Dotknij zwierzęcia i powiedz, kto ledwo je pokona.',
        heading: 'Tier lista zwierząt',
        lead: '{n} prawdziwych zwierząt od S do F, według siły w walce. Dotknij jednego: kto je pokona, ale ledwo?',
        tiers: ['Szczyt', 'Elita', 'Silne', 'Średnie', 'Słabe', 'Przekąska'],
        other: 'albo wpisz inne zwierzę',
        how: [
            ['Jakie jest najsilniejsze zwierzę świata?', 'Według naszych ocen kolejność jest taka: {order}.'],
            ['Jak powstaje ta lista?', 'Każde zwierzę ma sześć ocen od 0 do 100: {stats}. Z nich wychodzi jego siła. Od {S} jest w S, od {A} w A, od {B} w B, od {C} w C, a od {D} w D.'],
            ['Czy liczy się rozmiar?', 'Tak. Mrówka może być bardzo silna jak na swój rozmiar, a i tak przegrać z wilkiem. Dlatego małe zwierzęta są na dole.']
        ]
    },
    pt: {
        title: 'Tier list de animais: {n} animais por força, de S a F',
        description: '{n} animais de verdade em ordem de força numa luta, do S ao F. No topo: {top}. Toque num deles e diga quem ganha dele por pouco.',
        heading: 'Tier list de animais',
        lead: '{n} animais de verdade, do S ao F, pela força numa luta. Toque num deles: quem ganha dele, mas por muito pouco?',
        tiers: ['Topo', 'Elite', 'Forte', 'Normal', 'Fraco', 'Lanche'],
        other: 'ou digite outro animal',
        how: [
            ['Qual é o animal mais forte do mundo?', 'Pelas nossas notas, a ordem é esta: {order}.'],
            ['Como a lista é feita?', 'Cada animal tem seis notas de 0 a 100: {stats}. Delas sai a força dele. Com {S} ou mais ele fica no S, com {A} no A, com {B} no B, com {C} no C e com {D} no D.'],
            ['O tamanho conta?', 'Conta. Uma formiga pode ser fortíssima para o tamanho dela e mesmo assim perder de um lobo. Por isso os animais pequenos ficam lá embaixo.']
        ]
    },
    ru: {
        title: 'Тир-лист животных: {n} животных по силе, от S до F',
        description: '{n} настоящих животных по силе в бою, от S до F. На самом верху: {top}. Нажми на животное и скажи, кто победит его еле-еле.',
        heading: 'Тир-лист животных',
        lead: '{n} настоящих животных от S до F, по силе в бою. Нажми на любое: кто его победит, но еле-еле?',
        tiers: ['Вершина', 'Элита', 'Сильные', 'Средние', 'Слабые', 'Перекус'],
        other: 'или впиши другое животное',
        how: [
            ['Какое животное самое сильное в мире?', 'По нашим оценкам порядок такой: {order}.'],
            ['Как составлен этот список?', 'У каждого животного шесть оценок от 0 до 100: {stats}. Из них складывается его сила. От {S} животное в S, от {A} в A, от {B} в B, от {C} в C, от {D} в D.'],
            ['Размер важен?', 'Да. Муравей может быть очень сильным для своего размера и всё равно проиграть волку. Поэтому маленькие животные внизу.']
        ]
    },
    ja: {
        title: '動物の強さTier表：最強は？{n}種をランキング',
        description: '実在する{n}種の動物を、戦いでの強さでSからFまでランキング。トップは{top}。動物をタップして、ギリギリで勝てる動物を答えよう。',
        heading: '動物の強さTier表',
        lead: '実在する{n}種の動物を、戦いでの強さでSからFまで並べました。動物をタップ：ギリギリで勝てるのはだれ？',
        tiers: ['頂点', 'エリート', '強い', 'ふつう', '弱い', 'おやつ'],
        other: 'ほかの動物を入力する',
        how: [
            ['世界で一番強い動物は？', 'この表での順位は、{order}です。'],
            ['どうやって決めているの？', 'どの動物にも0から100までの点数が6つあります。{stats}です。そこから強さが決まります。{S}以上がS、{A}以上がA、{B}以上がB、{C}以上がC、{D}以上がDです。'],
            ['大きさは関係ある？', 'あります。アリは体の大きさのわりにとても強いのに、オオカミには勝てません。だから小さい動物は下のほうにいます。']
        ]
    }
};

export const tierPath = (code = 'en') => `${code === 'en' ? '' : `/${code}`}/tier-list`;
// Every version of the list, for search engines: each page names them all, the English one too.
export const versions = [['x-default', tierPath()], ...['en', ...Object.keys(TIER_WORDS)].map((code) => [code, tierPath(code)])];

// A name on a small tile: it shrinks until its longest word fits (`letters`), and a word that would get too small for that
// may break, German and Japanese at the next part of the word and Russian between syllables. In English only “Hippopotamuses” is that long.
const PARTS = {
    en: 'muses',
    de: 'adler|amazone|anbeterin|antilope|barsch|beutler|bussard|falke|fisch|fleder|frosch|geringelter|gleit|hyäne|käfer|katze|krabben|krebs|krokodil|laub|maus|nashorn|netz|nische|otter|pferd|schildkröte|schlange|schrecken|schwein|seeadler|sische|sittich|skorpion|spinne|taucher|tinten|zacken|ziege',
    es: 'huesos',
    ja: 'アカイカ|アカシカ|アカミミガメ|アザラシ|アダー|アナコンダ|アマガエル|アンコウ|アンテロープ|イーター|イヌワシ|イルカ|インコ|ウータン|ウオ|エイ|エボシ|オオ|オコゼ|カジキ|カブト|カミキリ|カワセミ|ガビアル|キツネザル|キャット|ギツネ|クサリヘビ|クジラ|クマタカ|クロクマ|(?<!ヒ)グマ|コウモリ|コブラ(?!クダ)|コンゴウ|サソリ|サンショウ|ザメ|シボグモ|シャコ|ジサイ|ジョウゴ|スイギュウ|スネーク|スラング|ゾウガメ|タイパン|タランチュラ|ダコ|チョウ(?!チン)|ツノメドリ|デスアダー|デバネズミ|デビル|トカゲ|ドクトカゲ|ナマズ|ニシキヘビ|ハイエナ|ハウンド|ハムスター|バード|パンダ|ヒグマ|ブラウン|ペンギン|ホウズキ|ホーク|ホーン|ボウシ|マスター|マダラ|マンバ|ミツバチ|メキシコ|モドキ|モモンガ|ライオン|ラクダ|ラット|ランディ|リクガメ|リクター|レッドニー|ワイラー|ワシ|ワラビー',
    pl: 'czelna|kolanowy|niedźwiedź|pierścieniowa|zowana'
};
const [ANY, VOWEL, HARD] = ['[а-яё]', '[аеёиоуыэюя]', '[бвгджзклмнпрстфхцчшщ]'];
const SYLLABLES = [['[йъь]', ANY + ANY], [VOWEL, VOWEL + ANY], [VOWEL + HARD, HARD + VOWEL], [HARD + VOWEL, HARD + VOWEL], [VOWEL + HARD, HARD + HARD + VOWEL], [VOWEL + HARD + HARD, HARD + HARD + VOWEL]]
    .map(([before, after]) => new RegExp(`(${before})(${after})`, 'gi'));
const [HYPHEN, NOTHING] = ['\u00AD', '\u200B']; // what a break shows: a hyphen, or nothing in Japanese
const ROOM = { ja: { line: 6, wide: 1.9 }, ru: { line: 8, wide: 1.6 } }; // letters that fit on one line, and how much wider than ours they are
function breaks(code, word) {
    if (code === 'ru') return SYLLABLES.reduce((cut, rule) => cut.replace(rule, `$1${HYPHEN}$2`), word);
    if (!PARTS[code]) return word;
    return word.replace(new RegExp(`(?<=.{${code === 'ja' ? 2 : 4}})(?=${PARTS[code]})`, 'g'), code === 'ja' ? NOTHING : HYPHEN);
}
export function onTile(code, name) {
    const { line = 13, wide = 1 } = ROOM[code] || {};
    const said = name.replace(/[^\s・-]+/g, (word) => (word.length > line ? breaks(code, word) : word)).replaceAll('・', `・${NOTHING}`);
    const words = said.match(/[^\s・-]+-?/g).map((word) => (/[\u00AD\u200B]/.test(word) ? Math.min(word.length, line, 11) : word.length));
    return { name: said, letters: Math.round(Math.max(...words) * wide * 10) / 10 };
}

export const fill = (line, values) => line.replace(/\{(\w+)\}/g, (gap, name) => values[name] ?? gap);
