// The words of /games-like-krillion/animals (English) and of the same page in eight more languages (/games-like-krillion/de …).
// People look for "krillion animal version", "Krillion auf Deutsch" or "Krillion en español", and ours is a game of that kind
// that speaks nine languages. Every page says that it is our own game and what is different about it. The list of other
// people's games is English only (lib/krillion-list.mjs). {animals} is how many there are. The last line of `daily` only
// shows until the daily game speaks the language too. test/like-krillion.test.js reads all of it.
export const LIKE = {
    en: {
        title: 'A Game Like Krillion With Animals: Free, No Daily Limit',
        description: 'Like Krillion, but every answer is an animal: name one nobody else thinks of, and the rarer it is, the more points. As often as you like, free, no sign-up.',
        heading: 'Like Krillion, but with animals',
        lead: 'You get an animal. Name one that would beat it, but only barely. Win with 1 HP left and that’s 100 points.',
        play: 'Play now',
        note: 'Against the computer. Free, no sign-up, as many times as you like.',
        friends: ['With friends', 'One of you plays on the big screen, everybody else on their phone. They get in with a code, with no app and no account. The animal most of them pick and yours fight the same opponent, and the closer win takes the round. With two of you, it’s a 1v1.', 'Open a room'],
        different: ['What’s different from Krillion?', 'In Rare Spawn every question is about animals, and the points come from how rarely people look one up. In Extreme Diff it isn’t the rarest answer that counts but the closest win, with {animals} real animals.'],
        daily: ['Every day', 'Seven fights a day, the same for everybody.', 'Play today’s 7 fights', ''],
        ours: 'We made both games ourselves. Krillion belongs to other people, and they have nothing to do with them.'
    },
    de: {
        title: 'Wie Krillion, nur mit Tierkämpfen: auf Deutsch und kostenlos',
        description: 'Ein Spiel wie Krillion auf Deutsch: Nenn ein Tier, das den Kampf ganz knapp gewinnt. Allein oder mit Freunden, so oft du willst, kostenlos, ohne Anmeldung.',
        heading: 'Wie Krillion, nur mit Tierkämpfen. Und auf Deutsch.',
        lead: 'Du bekommst ein Tier und nennst eins, das es schlagen würde, aber nur ganz knapp. Gewinnst du mit 1 HP übrig, sind das 100 Punkte.',
        play: 'Jetzt spielen',
        note: 'Gegen den Computer. Kostenlos, ohne Anmeldung, so oft du willst.',
        friends: ['Mit Freunden', 'Einer von euch spielt am großen Bildschirm, alle anderen am Handy. Sie kommen mit einem Code rein, ohne App und ohne Konto. Das Tier, das die meisten von ihnen schicken, und deins kämpfen gegen denselben Gegner, und der knappere Sieg holt die Runde. Zu zweit ist es ein 1 gegen 1.', 'Raum öffnen'],
        different: ['Was ist anders als bei Krillion?', 'Bei Krillion bringt die seltenste Antwort am meisten. Hier ist es der knappste Sieg, und jede Antwort ist eins von {animals} echten Tieren.'],
        daily: ['Jeden Tag', 'Sieben Kämpfe am Tag, für alle dieselben.', 'Zu den 7 Kämpfen von heute', 'Dieser Teil ist bisher nur auf Englisch.'],
        ours: 'Wir haben das Spiel selbst gebaut. Krillion ist von anderen Leuten, und die haben nichts damit zu tun.'
    },
    es: {
        title: 'Como Krillion, pero con peleas de animales: en español y gratis',
        description: 'Un juego como Krillion en español: di un animal que gane la pelea, pero por muy poco. Contra la máquina o con amigos, gratis, sin límite y sin registrarte.',
        heading: 'Como Krillion, pero con peleas de animales. Y en español.',
        lead: 'Te toca un animal y dices otro que le ganaría, pero por muy poco. Si ganas con 1 HP al final, son 100 puntos.',
        play: 'Jugar ahora',
        note: 'Contra la máquina. Gratis, sin registrarte y sin límite de partidas.',
        friends: ['Con amigos', 'Una persona juega en la pantalla grande y las demás desde el móvil. Entran con un código, sin app y sin cuenta. El animal que más elijan y el tuyo pelean contra el mismo rival, y la ronda es para quien gane por menos. Si son dos, es un 1 contra 1.', 'Abrir una sala'],
        different: ['¿En qué se diferencia de Krillion?', 'En Krillion, la respuesta más rara es la que más puntos da. Aquí es la victoria más ajustada, y cada respuesta es uno de {animals} animales reales.'],
        daily: ['Cada día', 'Siete peleas al día, las mismas para todo el mundo.', 'Ver las 7 peleas de hoy', 'Esta parte, de momento, solo está en inglés.'],
        ours: 'Este juego lo hicimos nosotros. Krillion es de otras personas, que no tienen nada que ver con él.'
    },
    fr: {
        title: 'Comme Krillion, mais avec des combats d’animaux : en français',
        description: 'Un jeu comme Krillion en français : trouve un animal qui gagne le combat, mais de justesse. Contre l’ordi ou entre amis, gratuit, illimité, sans inscription.',
        heading: 'Comme Krillion, mais avec des combats d’animaux. Et en français.',
        lead: 'On te donne un animal, et tu en cites un qui le battrait, mais de justesse. Si tu gagnes avec 1 HP restant, c’est 100 points.',
        play: 'Jouer maintenant',
        note: 'Contre l’ordi. Gratuit, illimité et sans inscription.',
        friends: ['Entre amis', 'Une personne joue sur le grand écran, les autres sur leur téléphone. On entre avec un code, sans appli et sans compte. L’animal qu’elles choisissent le plus et le tien affrontent le même adversaire, et la victoire la plus serrée remporte la manche. À deux, c’est un 1 contre 1.', 'Ouvrir une salle'],
        different: ['Quelle différence avec Krillion ?', 'Dans Krillion, c’est la réponse la plus rare qui rapporte le plus. Ici, c’est la victoire la plus serrée, et chaque réponse est l’un des {animals} vrais animaux du jeu.'],
        daily: ['Chaque jour', 'Sept combats par jour, les mêmes pour tout le monde.', 'Voir les 7 combats du jour', 'Pour l’instant, cette partie n’existe qu’en anglais.'],
        ours: 'Ce jeu, c’est nous qui l’avons fait. Krillion est à d’autres personnes, qui n’ont rien à voir avec lui.'
    },
    it: {
        title: 'Come Krillion, ma con combattimenti tra animali: in italiano',
        description: 'Un gioco come Krillion in italiano: scegli un animale che vince lo scontro, ma per un soffio. Contro il computer o con gli amici, gratis e senza limiti.',
        heading: 'Come Krillion, ma con gli animali che combattono. E in italiano.',
        lead: 'Ti tocca un animale e tu ne dici uno che lo batterebbe, ma per un soffio. Se vinci con 1 HP rimasto, sono 100 punti.',
        play: 'Gioca ora',
        note: 'Contro il computer. Gratis, senza registrarsi, quante volte vuoi.',
        friends: ['Con gli amici', 'Una persona gioca sullo schermo grande, le altre dal telefono. Entrano con un codice, senza app e senza account. L’animale che scelgono di più e il tuo affrontano lo stesso avversario, e il round va alla vittoria più risicata. In due è un 1 contro 1.', 'Apri una stanza'],
        different: ['Che differenza c’è con Krillion?', 'In Krillion vale di più la risposta più rara. Qui vale di più la vittoria più risicata, e ogni risposta è uno dei {animals} animali veri del gioco.'],
        daily: ['Ogni giorno', 'Sette combattimenti al giorno, uguali per tutti.', 'Vai ai 7 combattimenti di oggi', 'Per ora questa parte è solo in inglese.'],
        ours: 'Questo gioco l’abbiamo fatto noi. Krillion è di altre persone, che non c’entrano niente.'
    },
    pl: {
        title: 'Jak Krillion, ale z walkami zwierząt: po polsku i za darmo',
        description: 'Gra jak Krillion po polsku: podaj zwierzę, które wygra walkę, ale ledwo. Z komputerem albo ze znajomymi, za darmo, bez limitu i bez konta.',
        heading: 'Jak Krillion, ale z walkami zwierząt. I po polsku.',
        lead: 'Dostajesz zwierzę i podajesz takie, które by je pokonało, ale ledwo. Wygrana z 1 HP na koniec to 100 punktów.',
        play: 'Zagraj teraz',
        note: 'Z komputerem. Za darmo, bez konta, ile razy chcesz.',
        friends: ['Ze znajomymi', 'Jedna osoba gra na dużym ekranie, reszta na telefonach. Wchodzi się kodem, bez aplikacji i bez konta. Zwierzę, które wybiorą najczęściej, i twoje walczą z tym samym przeciwnikiem, a rundę zgarnia ta strona, która wygra bardziej na styk. We dwoje to pojedynek 1 na 1.', 'Otwórz pokój'],
        different: ['Czym to się różni od Krilliona?', 'W Krillionie najwięcej daje najrzadsza odpowiedź. Tutaj najwięcej daje wygrana na styk, a każda odpowiedź to jedno z {animals} prawdziwych zwierząt.'],
        daily: ['Codziennie', 'Siedem walk dziennie, takich samych dla wszystkich.', 'Zobacz 7 dzisiejszych walk', 'Ta część jest na razie tylko po angielsku.'],
        ours: 'Tę grę zrobiliśmy sami. Krillion należy do innych osób, które nie mają z nią nic wspólnego.'
    },
    pt: {
        title: 'Tipo Krillion, só que com luta de bichos: em português e grátis',
        description: 'Um jogo tipo Krillion em português: diga um bicho que vence a luta, mas por muito pouco. Contra o bot ou com os amigos, grátis, sem limite e sem cadastro.',
        heading: 'Tipo Krillion, só que com luta de bichos. E em português.',
        lead: 'Aparece um bicho e você diz outro que venceria, mas por muito pouco. Se vencer com 1 HP no fim, são 100 pontos.',
        play: 'Jogar agora',
        note: 'Contra o bot. Grátis, sem cadastro, quantas vezes quiser.',
        friends: ['Com os amigos', 'Uma pessoa joga na tela grande e as outras pelo celular. Elas entram com um código, sem app e sem conta. O bicho que elas mais escolherem e o seu enfrentam o mesmo rival, e a rodada é de quem vencer por menos. Em duas pessoas, vira um 1 contra 1.', 'Abrir uma sala'],
        different: ['Qual a diferença pro Krillion?', 'No Krillion, a resposta mais rara vale mais. Aqui é a vitória mais apertada, e cada resposta é um dos {animals} bichos de verdade do jogo.'],
        daily: ['Todo dia', 'Sete lutas por dia, iguais para todo mundo.', 'Ver as 7 lutas de hoje', 'Por enquanto, essa parte é só em inglês.'],
        ours: 'Este jogo é nosso, fomos nós que fizemos. O Krillion é de outras pessoas, que não têm nada a ver com ele.'
    },
    ru: {
        title: 'Как Krillion, только с боями животных: на русском, бесплатно',
        description: 'Игра как Krillion на русском: назови животное, которое победит в бою, но еле-еле. Против компа или с друзьями, бесплатно, без ограничений и регистрации.',
        heading: 'Как Krillion, только с боями животных. И на русском.',
        lead: 'Тебе выпадает животное, а ты называешь то, которое его победит, но еле-еле. Победа с 1 HP в запасе даёт 100 очков.',
        play: 'Играть',
        note: 'Против компа. Бесплатно, без регистрации, сколько угодно раз.',
        friends: ['С друзьями', 'Кто-то один играет на большом экране, остальные с телефонов. Заходят по коду, без приложения и без аккаунта. Животное, которое они назовут чаще всего, и твоё дерутся с одним и тем же соперником, и раунд берёт тот, у кого после победы меньше HP. Вдвоём получается дуэль 1 на 1.', 'Открыть комнату'],
        different: ['Чем отличается от Krillion?', 'В Krillion больше всего очков за самый редкий ответ. Здесь за победу с самым маленьким запасом HP, а отвечать можно любым из {animals} настоящих животных.'],
        daily: ['Каждый день', 'Семь боёв в день, одинаковых для всех.', 'Открыть 7 боёв дня', 'Эта часть пока только на английском.'],
        ours: 'Эту игру мы сделали сами. Krillion делают другие люди, и к нашей игре они не имеют отношения.'
    },
    ja: {
        title: 'Krillionみたいな動物バトルゲーム（日本語・無料）',
        description: 'Krillionみたいなゲームを日本語で。ギリギリで勝てる動物の名前を答えよう。CPUとは何度でも、友だちとはスマホで遊べます。無料、登録なし。',
        heading: 'Krillionみたいな動物バトル。しかも日本語。',
        lead: '動物が1匹出てくるので、それにギリギリで勝てる動物を答えよう。残りHP1で勝てば100点。',
        play: '今すぐ遊ぶ',
        note: '相手はCPU。無料、登録なし、何度でも。',
        friends: ['友だちと', '1人は大きな画面で、ほかの人はスマホで参加します。コードを入れるだけで、アプリもアカウントもいりません。みんなが一番多く選んだ動物とあなたの動物が同じ相手と戦って、よりギリギリで勝った方に1本。2人なら1対1の勝負になります。', 'ルームを開く'],
        different: ['Krillionとどう違う？', 'Krillionは珍しい答えほど高得点。こちらはギリギリで勝つほど高得点で、答えは実在する{animals}種の動物から選びます。'],
        daily: ['毎日', '1日7試合、全員同じ対戦です。', '今日の7試合を見る', 'この部分は今のところ英語だけです。'],
        ours: 'このゲームは私たちが作りました。Krillionは別の人たちのゲームで、関係はありません。'
    }
};
export const LIST = '/games-like-krillion';
export const pathFor = (code) => `${LIST}/${code === 'en' ? 'animals' : code}`;
// Where its buttons go. Alone it starts at once, and the language comes along.
export const playFor = (code) => `/vs-chat?solo&go${code === 'en' ? '' : `&lang=${code}`}`;
export const roomFor = (code) => `/vs-chat${code === 'en' ? '' : `?lang=${code}`}`;
