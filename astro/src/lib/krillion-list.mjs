// The games on /games-like-krillion besides our own. Each of them was opened and read on the day in CHECKED: free, and open
// to play without an account. Left out: games about songs, and copies that call themselves Krillion. `animal` is the photo
// beside a game, one that fits it.
export const CHECKED = '2026-12-26';
export const KINDS = [
    {
        heading: 'Rare answers win, like in Krillion',
        games: [
            { name: 'Quizzara', url: 'https://quizzara.com/', animal: 'sperm-whale', text: 'Seven questions, 25 seconds each, and rare answers take you deeper. That’s about as close to Krillion as it gets, and its endless mode is free.' },
            { name: 'Cosmillion', url: 'https://cosmillion.com/', animal: 'peregrine-falcon', text: 'Seven questions, 25 seconds each, and you go up in a rocket. Its unlimited mode is free, and a friend with your link gets the same seven.' },
            { name: 'Boreen', url: 'https://boreen.ie/', animal: 'golden-eagle', text: 'Seven questions about Ireland, 25 seconds each. The rarer your answer, the further you get down the road. Friends can start a league.' },
            { name: 'Minellion', url: 'https://minellion.io/', animal: 'badger', text: 'The Minecraft one. Name blocks, mobs and items, and the rare ones dig deeper. Extra digs are free, and there are rooms for friends.' },
            { name: 'MUNillion', url: 'https://gavelling.com/munillion', animal: 'emperor-penguin', text: 'Seven questions for Model UN fans, 30 seconds each: countries, committees, Security Council resolutions.' }
        ]
    },
    {
        heading: 'Rare answers, different rules',
        games: [
            { name: 'Unkrillion', url: 'https://unkrillion.app/', animal: 'leatherback-sea-turtle', text: 'You get the answer and write the question, and the rarest question wins. Seven a day, 60 seconds each, and free practice without a limit.' },
            { name: 'Farflung', url: 'https://farflung.game/', animal: 'albatross', text: 'Five questions a day, and you answer by pinning a country on the map. The rarer the country, the further you travel.' },
            { name: 'Seldom', url: 'https://www.playseldom.com/', animal: 'snow-leopard', text: 'One question a day and five guesses at the answer the fewest people would think of. The lowest score wins.' },
            { name: 'Anything Grid', url: 'https://anythinggrid.com/', animal: 'octopus', text: 'Nine boxes a day. Every answer has to fit its row and its column, and the more obscure it is, the better.' }
        ]
    },
    {
        heading: 'Common answers win',
        games: [
            { name: 'Noillirk', url: 'https://noillirk.com/', animal: 'wildebeest', text: 'Krillion backwards, its name too. Ten questions, and the answer most people give is worth the most. You can keep playing for free. It’s being renamed Crowdict.' },
            { name: 'Wonderhop', url: 'https://wonderhop.io/', animal: 'kangaroo', text: 'Four short games a day: the most common answer, the rarest, the oldest and the newest. In nine languages.' }
        ]
    }
];
export const OTHERS = KINDS.flatMap(({ games }) => games);

// The ones that go on for free after the first round, for /games-like-krillion/unlimited: what each of them is like without
// its daily limit. Looked at on the same day.
export const ENDLESS = [
    {
        heading: 'Rare answers win, like in Krillion',
        games: [
            { name: 'Quizzara', url: 'https://quizzara.com/', animal: 'sperm-whale', text: 'Its endless mode has five themes, or you mix them all. Seven questions a dive, as many dives as you like.' },
            { name: 'Cosmillion', url: 'https://cosmillion.com/', animal: 'peregrine-falcon', text: 'Up instead of down: rare answers push your rocket higher. Tap “Unlimited” for one flight after the other, seven questions each.' },
            { name: 'Minellion', url: 'https://minellion.io/unlimited', animal: 'badger', text: 'Only Minecraft: blocks, mobs, items. There were 82 extra digs when we looked, and one more comes every day.' }
        ]
    },
    {
        heading: 'Different rules',
        games: [
            { name: 'Unkrillion', url: 'https://unkrillion.app/unlimited', animal: 'leatherback-sea-turtle', text: 'You get the answer and write the question, and the rarest question wins. Seven new answers every round, as many rounds as you like.' },
            { name: 'Noillirk', url: 'https://noillirk.com/unlimited', animal: 'wildebeest', text: 'Here the most common answer wins. Pick 10 questions, 20 or no end, about everything or one topic, like food, sports or geography.' }
        ]
    }
];
