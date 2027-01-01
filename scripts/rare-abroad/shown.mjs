// Names that count in the game like any other, but are never an example and never stand on a letter page.
export const BAD = {
    ja: /神|カミサマ|オニ|鬼|アクマ|悪魔|デビル|テング|天狗|ユウレイ|幽霊|シニガミ|エンマ|閻魔|ホトケ|仏|カンノン|観音|エビス|恵比寿|ベンテン|弁天|リュウグウ|竜宮|ニンギョ|人魚|カッパ|河童|サタン|テンシ|天使|エンゼル|エンジェル|ヨウセイ|妖精|ヒトラリ|フン|クソ|糞|ヘッピリムシ|オナラ|トイレ|便所|ウンコ|ウンチ|ドラゴン|デーモン|ケツァルコアトル|ケルベロス|スフィンクス|アヌビス|ゼウス|オーディン|アフロディ|アポロン|ヴィーナス|ビーナス|ドラキュラ|キマイラ|メデューサ|グリフォン|ハルピュイア|ポセイドン|ディアブロ|ハーピー|ヒドラ|バジリスク|バシリスク|ダーウィン|ヘラクレス|ペガサス|ユニコーン|女|姫|ヒメ|女王|ジョオウ|ワイン|ビール|クリスマス|[科属目綱類族]$/,
    ru: /божи|богин|свящ|храмов|сфинкс|христ|гоблин|геркулес|гарпи|пегас|рождеств|единорог|аргонавт|эльф|геракл|гол[иа]аф|дарвин|дьявол|божь|боже|богомол|демон|сатан|ангел|свят|ведьм|черт|чёрт|дракон|вампир|рождеств|магич|мифич|эволюц|удача|винный|пивн|любов/i,
    tr: /harpia|harpi |peygamber|herkül|şeytan|melek|tanrı|aziz|cadı|ejder|vampir|noel|büyücü|evrim|şans|şarap|aşk/i,
    nl: /christus|harpij|eenhoorn|hercules|duivel|god(s|in)?\b|engel|heilig|sint-|demon|heks|draak|vampier|kerst|evolutie|geluk|wijn|liefde/i,
    sv: /harpyja|pegas|enhörning|herkules|troll|djävul|ängel|gud|helig|demon|häxa|drake|vampyr|julgran|evolution|lycka|kärlek/i,
    id: /bidadari|harpy|herkules|setan|iblis|malaikat|dewa|dewi|suci|naga\b|vampir|natal|evolusi|untung|cinta/i, de: /teufel|gott|dämon|geist|hexe|satan|christ|kreuz|jesus|madonna|heilig|pfaff|toten/i, es: /diablo|dios|demonio|fantasma|bruja|satan|cristo|jesu|virgen|santo|santa|muerte|puta|zorra|perra|cabr[oó]n/i, pt: /diabo|deus|dem[oô]nio|fantasma|bruxa|satan|cristo|jesus|virgem|santo|santa|morte|veado|piranha|cadela/i,
    fr: /diable|dieu|d[ée]mon|fant[ôo]me|sorci|satan|christ|j[ée]sus|vierge|saint|mort\b|chienne|pute/i, it: /diavol|dio\b|dea\b|demon|fantasma|strega|satan|cristo|ges[uù]|madonna|santo|santa|morte|troia|vacca|cagna/i, pl: /diabe|b[oó]g|demon|duch|wied[źz]m|szatan|chryst|jezus|matk|święt|trup|śmier|suka/i };
// what leads to an animal's page but is no animal: its meat, its breeding, its hunt

// The five languages of December 27, 2026: names of whole families aren't shown either.
export const FRESH = ['ru', 'tr', 'nl', 'sv', 'id', 'ja'];
export const FAMILY_NAME = /(овые|образные|гадрозавриды|giller|achtigen|fåglar|fiskar|ingar|familie)$/i;

// "Mönchsrobbe" (monk seal) and "cardenal" have a job in their name, as in the English game. They always count, whatever a second
// reading of the word lists takes out, and are no examples.
export const CLERGY = {
    ja: [],
    de: ['mönch', 'mönchs', 'nonne', 'nonnen', 'kardinal', 'bischof', 'priester', 'pfarrer'], es: ['monje', 'monja', 'monjita', 'fraile', 'frailecillo', 'cardenal', 'cardenalito', 'obispo', 'sacerdote'],
    fr: ['moine', 'nonne', 'nonnette', 'cardinal', 'évêque', 'prêtre'], it: ['monaco', 'monaca', 'frate', 'cardinale', 'vescovo', 'prete'], pl: ['mnich', 'mniszka', 'mniszek', 'kardynał', 'kardynałek', 'biskup'],
    pt: ['monge', 'freira', 'freirinha', 'frade', 'cardeal', 'cardealzinho', 'bispo'], ru: ['монах', 'монахиня', 'монашка', 'монашенка', 'кардинал', 'епископ'], tr: ['keşiş', 'rahip', 'rahibe', 'kardinal', 'papaz'],
    nl: ['monnik', 'monniks', 'nonnetje', 'kardinaal', 'kardinaals', 'bisschop'], sv: ['munk', 'nunna', 'kardinal', 'biskop', 'präst'], id: ['biarawan', 'biarawati', 'rahib', 'kardinal', 'uskup'] };
