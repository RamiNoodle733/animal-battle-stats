// Check the written form, before the book folds sounds or removes ー. A longer ending wins (イルカ before カ).
const ENDINGS = [
    'エビ カニ イカ タコ サメ エイ ウオ ザメ ダイ フグ ハゼ コイ フナ マス サケ アジ イワシ ウナギ ナマズ タツ クジラ イルカ アザラシ アシカ オットセイ',
    'ムシ クモ グモ バチ ハチ アリ チョウ アゲハ ガ トンボ セミ バッタ コオロギ キリギリス カマキリ カブト クワガタ ゴミムシ テントウ ホタル ハエ カ アブ ノミ シラミ ダニ',
    'サソリ ムカデ ヤスデ ナメクジ マイマイ カタツムリ ガイ ウミウシ ヒトデ ウニ ナマコ クラゲ サンゴ イソギンチャク',
    'カエル ガエル イモリ サンショウウオ ヤモリ トカゲ ヘビ カメ ガメ ワニ ドリ トリ ワシ タカ フクロウ ミミズク カモ ガモ ツル サギ カラス スズメ ツバメ インコ オウム ペンギン カモメ キツツキ ハト バト',
    'ネコ イヌ キツネ タヌキ クマ グマ シカ ジカ ウシ ウマ ヤギ ヒツジ サル ザル ネズミ リス ウサギ コウモリ モグラ イタチ カワウソ サウルス ドン プス ケラトプス'
].join(' ').split(' ').sort((a, b) => b.length - a.length);

// The reviewed first nouns in said/ar.json, without articles or vowel signs.
// Never collect arbitrary text, punctuation, digits, or a person's single name.
const ARABIC_HEADS = new Set('دب قرش حوت دلفين فيل تمساح فقمه نمر اسد فهد قط كلب ذيب ثعلب قرد غزال ظبي ايل بقر بقره ثور جاموس ماعز خروف كبش حصان حمار جمل ارنب فار جرذ سنجاب خفاش طاير نسر عقاب صقر باز حداه بومه بطه اوزه بطريق ببغا حمامه غراب ديك دجاجه سمكه سمك شفنين انقليس سلحفاه سحليه حربا ورل ثعبان افعي كوبرا اصله ضفدع علجوم سمندل عنكبوت عقرب خنفسا فراشه عثه نحله نمله دبور ذبابه بعوضه جراده صرصور سلطعون روبيان كركند اخطبوط حبار حلزون قنديل نجم'.split(' '));
export function gapName(word, lang = 'ja') {
    if (lang === 'ar') return typeof word === 'string' && word.length <= 30 && /^[ا-ي]{2,10}(?: [ا-ي]{2,15}){1,2}$/.test(word) && ARABIC_HEADS.has(word.split(' ')[0]);
    if (typeof word !== 'string' || !/^[ァ-ヺー]{5,20}$/.test(word)) return false;
    const ending = ENDINGS.find(end => word.endsWith(end));
    return !!ending && (ending.length > 2 || word.length >= 6);
}

export function keepGap(game, word, lang) {
    if (!gapName(word, lang)) return;
    game.gaps = [word, ...(game.gaps || []).filter(old => old !== word)].slice(0, 3);
}
