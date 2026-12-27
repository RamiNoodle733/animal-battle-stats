// Names that count in the game like any other, but are never an example and never stand on a letter page.
export const BAD = {
    ru: /божи|богин|свящ|храмов|сфинкс|христ|гоблин|геркулес|гарпи|пегас|рождеств|единорог|аргонавт|эльф|геракл|гол[иа]аф|дарвин|дьявол|божь|боже|богомол|демон|сатан|ангел|свят|ведьм|черт|чёрт|дракон|вампир|рождеств|магич|мифич|эволюц|удача|винный|пивн|любов/i,
    tr: /harpia|harpi |peygamber|herkül|şeytan|melek|tanrı|aziz|cadı|ejder|vampir|noel|büyücü|evrim|şans|şarap|aşk/i,
    nl: /christus|harpij|eenhoorn|hercules|duivel|god(s|in)?\b|engel|heilig|sint-|demon|heks|draak|vampier|kerst|evolutie|geluk|wijn|liefde/i,
    sv: /harpyja|pegas|enhörning|herkules|troll|djävul|ängel|gud|helig|demon|häxa|drake|vampyr|julgran|evolution|lycka|kärlek/i,
    id: /bidadari|harpy|herkules|setan|iblis|malaikat|dewa|dewi|suci|naga\b|vampir|natal|evolusi|untung|cinta/i, de: /teufel|gott|dämon|geist|hexe|satan|christ|kreuz|jesus|madonna|heilig|pfaff|toten/i, es: /diablo|dios|demonio|fantasma|bruja|satan|cristo|jesu|virgen|santo|santa|muerte|puta|zorra|perra|cabr[oó]n/i, pt: /diabo|deus|dem[oô]nio|fantasma|bruxa|satan|cristo|jesus|virgem|santo|santa|morte|veado|piranha|cadela/i,
    fr: /diable|dieu|d[ée]mon|fant[ôo]me|sorci|satan|christ|j[ée]sus|vierge|saint|mort\b|chienne|pute/i, it: /diavol|dio\b|dea\b|demon|fantasma|strega|satan|cristo|ges[uù]|madonna|santo|santa|morte|troia|vacca|cagna/i, pl: /diabe|b[oó]g|demon|duch|wied[źz]m|szatan|chryst|jezus|matk|święt|trup|śmier|suka/i };
// what leads to an animal's page but is no animal: its meat, its breeding, its hunt

// The five languages of December 27, 2026: names of whole families aren't shown either.
export const FRESH = ['ru', 'tr', 'nl', 'sv', 'id'];
export const FAMILY_NAME = /(овые|образные|гадрозавриды|giller|achtigen|fåglar|fiskar|ingar|familie)$/i;
