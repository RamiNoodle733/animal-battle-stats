// What a chat types around the animals in !fight (lib/chat-fight.mjs), in the languages of data/tongues.
//   versus   between two animals. "vs" works everywhere
//   people   what stands for a human in "100 men vs 1 gorilla", and human: how the bot writes that
//   me       the chatter's own animal
//   the      what a name can start with
//   not      what nobody gets for the day here, on top of the English list (DEALT): the bot says it about a real person,
//            and there it's also an insult, a thief, a glutton or a star sign
//   stem     what stays of a name with an ending that its list of forms (data/tongues) doesn't have
//   busy     what the bot says when the animals can't be read
export const FIGHT = {
    de: {
        versus: 'gegen oder',
        people: 'mensch menschen mann männer maenner männern leute leuten typ typen kerl kerle person personen',
        me: 'ich mich mir',
        the: 'ein eine einen einem einer der die das den dem',
        human: { one: 'Mensch', other: '{n} Menschen' },
        not: 'goose wolverine porcupine coconut-crab ibex markhor bighorn-sheep harpy-eagle musk-ox praying-mantis ladybug tasmanian-devil',
        busy: 'Die Arena macht kurz Pause. Versuch es gleich noch mal.'
    },
    es: {
        versus: 'contra o',
        people: 'humano humanos hombre hombres persona personas tipo tipos tío tíos gente',
        me: 'yo mí',
        the: 'un una unos unas el la los las al',
        human: { one: 'Humano', other: '{n} humanos' },
        not: 'goose wolverine great-horned-owl ladybug musk-ox bighorn-sheep markhor porcupine rabbit harpy-eagle secretary-bird praying-mantis tasmanian-devil',
        busy: 'La arena está en pausa. Prueba otra vez en un momento.'
    },
    fr: {
        versus: 'contre ou',
        people: 'humain humains homme hommes personne personnes mec mecs gars type types gens',
        me: 'moi je',
        the: 'un une des du d le la les l',
        human: { one: 'Humain', other: '{n} humains' },
        not: 'goose wolverine badger porcupine markhor bighorn-sheep harpy-eagle musk-ox praying-mantis tasmanian-devil',
        busy: 'L’arène fait une petite pause. Réessaie dans un instant.'
    },
    it: {
        versus: 'contro o oppure',
        people: 'umano umani uomo uomini persona persone tizio tizi gente',
        me: 'io me',
        the: 'un uno una il lo la i gli le l',
        human: { one: 'Umano', other: '{n} umani' },
        not: 'goose wolverine harpy-eagle bighorn-sheep markhor porcupine rabbit musk-ox praying-mantis tasmanian-devil',
        busy: 'L’arena è in pausa. Riprova tra poco.'
    },
    ja: {
        versus: '対',
        people: '人 人間 ヒト ひと 男 男性 大人',
        me: '私 わたし 俺 おれ 僕 ぼく 自分',
        the: '',
        human: { one: '人間', other: '人間{n}人' },
        not: 'albatross tasmanian-devil',
        busy: 'アリーナは休憩中。少し待ってからもう一度試してね。'
    },
    pl: {
        versus: 'kontra przeciw przeciwko czy albo lub',
        people: 'człowiek człowieka człowiekiem ludzie ludzi ludziom ludźmi mężczyzna mężczyzny mężczyzn mężczyźni facet faceta faceci facetów chłop chłopa chłopów osoba osób osoby',
        me: 'ja mnie mną',
        the: 'jeden jedna jedno jednego jednej',
        human: { one: 'Człowiek', other: '{n} ludzi' },
        not: 'goose moose wolverine bighorn-sheep musk-ox ibex markhor porcupine harpy-eagle philippine-eagle secretary-bird tasmanian-devil',
        busy: 'Arena ma krótką przerwę. Spróbuj za chwilę.',
        // lew, przeciwko lwu, 5 lwów
        stem(word) {
            const stem = word.replace(/(?:i?owi|ow|u|i)$/, '');
            return { lw: 'lew', orl: 'orzel', ps: 'pies' }[stem] || stem;
        }
    },
    pt: {
        versus: 'contra ou x',
        people: 'humano humanos homem homens pessoa pessoas cara caras gente',
        me: 'eu mim',
        the: 'um uma uns umas o a os as',
        human: { one: 'Humano', other: '{n} humanos' },
        not: 'goose wolverine badger bighorn-sheep markhor porcupine musk-ox harpy-eagle secretary-bird tasmanian-devil',
        busy: 'A arena está em pausa. Tente de novo daqui a pouco.'
    },
    ru: {
        versus: 'против или',
        people: 'человек человека людей люди мужик мужика мужики мужиков мужчина мужчины мужчин',
        me: 'я меня мной мне',
        the: 'один одна одно одного одной',
        human: { one: 'Человек', few: '{n} человека', other: '{n} человек' },
        not: 'goose moose wolverine ibex markhor bighorn-sheep reindeer coconut-crab puffin musk-ox ladybug harpy-eagle porcupine arctic-fox tasmanian-devil',
        busy: 'Арена на паузе. Попробуй чуть позже.'
    }
};
