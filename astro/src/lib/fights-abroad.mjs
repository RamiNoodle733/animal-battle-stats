// The animal fights people type into Google ("löwe gegen tiger wer gewinnt", "leão vs tigre quem ganha"), answered in eight
// languages: /de/loewe-gegen-tiger, /pt/leao-vs-tigre and so on, and each language's front page with all of them (/de, /pt).
// The page is pages/[tongue]/[...fight].astro. Who wins, how often and how many it would take come from the model and the
// animals' data when the site is built. Here are only the words and the addresses. The English ones are /compare/….
// test/fights-abroad.test.js reads all of it.
export const FIGHTS = [
    ['african-lion', 'siberian-tiger'], ['gorilla', 'african-lion'], ['gorilla', 'siberian-tiger'], ['gorilla', 'grizzly-bear'],
    ['siberian-tiger', 'grizzly-bear'], ['african-lion', 'grizzly-bear'], ['african-lion', 'nile-crocodile'], ['african-lion', 'hippopotamus'],
    ['african-lion', 'african-elephant'], ['african-lion', 'hyena'], ['african-lion', 'jaguar'], ['african-lion', 'leopard'],
    ['african-lion', 'rhinoceros'], ['gorilla', 'leopard'], ['gorilla', 'polar-bear'], ['hippopotamus', 'rhinoceros'],
    ['gorilla', 'orangutan'], ['gorilla', 'chimpanzee']
];
const all = FIGHTS.length;

// What our lengths measure, where it matters: a tiger's is with its tail, a lion's without, a gorilla's is how tall it stands
// and a chimpanzee's is its head and body (animal-research-for-update/animals). `measured` says it in each language.
export const LENGTHS = { 'siberian-tiger': 0, 'nile-crocodile': 0, jaguar: 0, 'african-lion': 1, hyena: 1, leopard: 1, rhinoceros: 1, gorilla: 2, chimpanzee: 3 };

// A name changes with its place in a sentence (der Löwe, gegen den Löwen), so every form is written out, one animal a line.
// The first line says what is what: `address` stands in the page's address, `asked` is what people type (a plain "bear"),
// `name` stands under its photo, `the` wins, `beaten` loses, `one` is the single strong one and `many` are the weak ones.
const forms = (text) => {
    const [[, ...columns], ...rows] = text.trim().split('\n').map((line) => line.split('|').map((cell) => cell.trim()));
    return Object.fromEntries(rows.map(([slug, ...cells]) => [slug, Object.fromEntries(columns.map((column, index) => [column, cells[index]]))]));
};

// `because` is what speaks for an animal: by a little, clearly, by a lot. `exact` replaces a name from data/tongues in the table.
export const ABROAD = {
    es: {
        animals: forms(`
            animal           | address     | asked       | name        | the             | beaten          | one               | many
            african-lion     | leon        | león        | león        | el león         | al león         | a un león         | leones
            siberian-tiger   | tigre       | tigre       | tigre       | el tigre        | al tigre        | a un tigre        | tigres
            gorilla          | gorila      | gorila      | gorila      | el gorila       | al gorila       | a un gorila       | gorilas
            grizzly-bear     | oso         | oso         | oso grizzly | el oso grizzly  | al oso grizzly  | a un oso grizzly  | osos grizzly
            nile-crocodile   | cocodrilo   | cocodrilo   | cocodrilo   | el cocodrilo    | al cocodrilo    | a un cocodrilo    | cocodrilos
            hippopotamus     | hipopotamo  | hipopótamo  | hipopótamo  | el hipopótamo   | al hipopótamo   | a un hipopótamo   | hipopótamos
            african-elephant | elefante    | elefante    | elefante    | el elefante     | al elefante     | a un elefante     | elefantes
            hyena            | hiena       | hiena       | hiena       | la hiena        | a la hiena      | a una hiena       | hienas
            jaguar           | jaguar      | jaguar      | jaguar      | el jaguar       | al jaguar       | a un jaguar       | jaguares
            leopard          | leopardo    | leopardo    | leopardo    | el leopardo     | al leopardo     | a un leopardo     | leopardos
            rhinoceros       | rinoceronte | rinoceronte | rinoceronte | el rinoceronte  | al rinoceronte  | a un rinoceronte  | rinocerontes
            polar-bear       | oso-polar   | oso polar   | oso polar   | el oso polar    | al oso polar    | a un oso polar    | osos polares
            orangutan        | orangutan   | orangután   | orangután   | el orangután    | al orangután    | a un orangután    | orangutanes
            chimpanzee       | chimpance   | chimpancé   | chimpancé   | el chimpancé    | al chimpancé    | a un chimpancé    | chimpancés
        `),
        exact: {},
        address: (a, b) => `${a.address}-vs-${b.address}`,
        pair: (a, b) => `${a.asked} vs. ${b.asked}`,
        question: (a, b) => `${a.asked} vs. ${b.asked}: ¿quién gana?`,
        title: (a, b) => `${a.asked} vs. ${b.asked}: ¿quién gana en una pelea?`,
        answer: (winner, loser, n) => `${winner.the} le gana ${loser.beaten} en ${n} de cada 100 peleas.`,
        even: 'Empate: cada uno gana 50 de cada 100 peleas.',
        short: (winner, n) => `Gana ${winner.the}, ${n} de 100`,
        shortEven: 'Empate, 50 de 100',
        takes: (weak, strong, n) => `Harían falta ${n} ${weak.many} para ganarle ${strong.one}.`,
        rest: ['Compara también su peso y seis notas de 0 a 100.', 'Mira todos los números.'],
        numbers: 'Los números, cara a cara',
        rows: { weight: 'Peso', length: 'Longitud', speed: 'Velocidad máxima', scores: 'Notas de 0 a 100', attack: 'Ataque', defense: 'Defensa', agility: 'Agilidad', stamina: 'Resistencia', intelligence: 'Inteligencia', special: 'Habilidades especiales' },
        measured: ['con cola', 'sin cola', 'de pie', 'cabeza y cuerpo'],
        strengths: 'Lo que tiene a favor cada uno',
        because: {
            attack: ['pega un poco más fuerte', 'pega más fuerte', 'pega mucho más fuerte'],
            defense: ['aguanta un poco mejor los golpes', 'aguanta mejor los golpes', 'aguanta mucho mejor los golpes'],
            agility: ['es un poco más ágil', 'es más ágil', 'es mucho más ágil'],
            stamina: ['tarda un poco más en cansarse', 'tarda más en cansarse', 'tarda mucho más en cansarse'],
            intelligence: ['es un poco más inteligente', 'es más inteligente', 'es mucho más inteligente'],
            special: ['tiene habilidades especiales un poco mejores', 'tiene mejores habilidades especiales', 'tiene habilidades especiales mucho mejores'],
            speed: ['corre un poco más rápido', 'corre más rápido', 'corre mucho más rápido'],
            weight: ['pesa un poco más', 'pesa más'],
            times: (n) => `pesa ${n} veces más`
        },
        honest: 'Lo calcula nuestro modelo con los datos de {animals} animales. Ningún animal tuvo que pelear para eso.',
        barely: (animal) => `¿Qué animal le gana ${animal.beaten}, pero por muy poco?`,
        more: 'Más peleas',
        all: `Ver las ${all} peleas`,
        picture: 'Extreme Diff, el juego de peleas de animales',
        front: {
            title: `¿Quién gana? ${all} peleas de animales, con la respuesta`,
            description: 'León contra tigre, gorila contra oso, león contra hipopótamo: quién gana, en cuántas de cada 100 peleas, y cuántos harían falta para ganarle al más fuerte.',
            heading: `¿Quién gana? ${all} peleas de animales`,
            lead: 'Toca una pelea para ver los números y cuántos harían falta para ganarle al más fuerte.',
            turn: 'Ahora te toca a ti'
        }
    },
    de: {
        animals: forms(`
            animal           | address    | asked      | name       | the            | beaten          | one              | many
            african-lion     | loewe      | Löwe       | Löwe       | der Löwe       | den Löwen       | einen Löwen      | Löwen
            siberian-tiger   | tiger      | Tiger      | Tiger      | der Tiger      | den Tiger       | einen Tiger      | Tiger
            gorilla          | gorilla    | Gorilla    | Gorilla    | der Gorilla    | den Gorilla     | einen Gorilla    | Gorillas
            grizzly-bear     | baer       | Bär        | Grizzlybär | der Grizzlybär | den Grizzlybären | einen Grizzlybären | Grizzlybären
            nile-crocodile   | krokodil   | Krokodil   | Krokodil   | das Krokodil   | das Krokodil    | ein Krokodil     | Krokodile
            hippopotamus     | nilpferd   | Nilpferd   | Nilpferd   | das Nilpferd   | das Nilpferd    | ein Nilpferd     | Nilpferde
            african-elephant | elefant    | Elefant    | Elefant    | der Elefant    | den Elefanten   | einen Elefanten  | Elefanten
            hyena            | hyaene     | Hyäne      | Hyäne      | die Hyäne      | die Hyäne       | eine Hyäne       | Hyänen
            jaguar           | jaguar     | Jaguar     | Jaguar     | der Jaguar     | den Jaguar      | einen Jaguar     | Jaguare
            leopard          | leopard    | Leopard    | Leopard    | der Leopard    | den Leoparden   | einen Leoparden  | Leoparden
            rhinoceros       | nashorn    | Nashorn    | Nashorn    | das Nashorn    | das Nashorn     | ein Nashorn      | Nashörner
            polar-bear       | eisbaer    | Eisbär     | Eisbär     | der Eisbär     | den Eisbären    | einen Eisbären   | Eisbären
            orangutan        | orang-utan | Orang-Utan | Orang-Utan | der Orang-Utan | den Orang-Utan  | einen Orang-Utan | Orang-Utans
            chimpanzee       | schimpanse | Schimpanse | Schimpanse | der Schimpanse | den Schimpansen | einen Schimpansen | Schimpansen
        `),
        exact: { rhinoceros: 'Breitmaul\u00ADnashorn' }, // a narrow table may break it there
        address: (a, b) => `${a.address}-gegen-${b.address}`,
        pair: (a, b) => `${a.asked} gegen ${b.asked}`,
        question: (a, b) => `${a.asked} gegen ${b.asked}: Wer gewinnt?`,
        title: (a, b) => `${a.asked} gegen ${b.asked}: Wer gewinnt den Kampf?`,
        answer: (winner, loser, n) => `${winner.the} gewinnt ${n} von 100 Kämpfen gegen ${loser.beaten}.`,
        even: 'Unentschieden: Beide gewinnen 50 von 100 Kämpfen.',
        short: (winner, n) => `${winner.the} gewinnt ${n} von 100`,
        shortEven: 'Unentschieden, 50 von 100',
        takes: (weak, strong, n) => `Es bräuchte ${n} ${weak.many}, um ${strong.one} zu schlagen.`,
        rest: ['Dazu Gewicht und sechs Werte von 0 bis 100 im Vergleich.', 'Mit allen Zahlen im Vergleich.'],
        numbers: 'Die Zahlen im Vergleich',
        rows: { weight: 'Gewicht', length: 'Länge', speed: 'Höchsttempo', scores: 'Punkte von 0 bis 100', attack: 'Angriff', defense: 'Verteidigung', agility: 'Wendigkeit', stamina: 'Ausdauer', intelligence: 'Intelligenz', special: 'Spezialfähigkeiten' },
        measured: ['mit Schwanz', 'ohne Schwanz', 'aufgerichtet', 'Kopf und Rumpf'],
        strengths: 'Was spricht für wen?',
        because: {
            attack: ['greift etwas stärker an', 'greift stärker an', 'greift viel stärker an'],
            defense: ['steckt etwas mehr ein', 'steckt mehr ein', 'steckt viel mehr ein'],
            agility: ['ist etwas wendiger', 'ist wendiger', 'ist viel wendiger'],
            stamina: ['hält etwas länger durch', 'hält länger durch', 'hält viel länger durch'],
            intelligence: ['ist etwas schlauer', 'ist schlauer', 'ist viel schlauer'],
            special: ['hat etwas bessere Spezialfähigkeiten', 'hat bessere Spezialfähigkeiten', 'hat viel bessere Spezialfähigkeiten'],
            speed: ['rennt etwas schneller', 'rennt schneller', 'rennt viel schneller'],
            weight: ['wiegt etwas mehr', 'wiegt mehr'],
            times: (n) => `ist ${n}-mal so schwer`
        },
        honest: 'Das hat unser Modell aus den Daten von {animals} Tieren ausgerechnet. Dafür musste kein Tier kämpfen.',
        barely: (animal) => `Welches Tier schlägt ${animal.beaten}, aber nur ganz knapp?`,
        more: 'Weitere Kämpfe',
        all: `Alle ${all} Kämpfe ansehen`,
        picture: 'Extreme Diff, das Spiel mit Tierkämpfen',
        front: {
            title: `Welches Tier gewinnt? ${all} Kämpfe mit Antwort`,
            description: 'Löwe gegen Tiger, Gorilla gegen Bär, Löwe gegen Nilpferd: wer gewinnt, wie viele von 100 Kämpfen und wie viele es bräuchte, um den Stärkeren zu schlagen.',
            heading: `Welches Tier gewinnt? ${all} Kämpfe`,
            lead: 'Tipp auf einen Kampf. Dann siehst du die Zahlen und wie viele es bräuchte, um den Stärkeren zu schlagen.',
            turn: 'Jetzt bist du dran'
        }
    },
    fr: {
        animals: forms(`
            animal           | address      | asked        | name         | the             | one             | many
            african-lion     | lion         | lion         | lion         | le lion         | un lion         | lions
            siberian-tiger   | tigre        | tigre        | tigre        | le tigre        | un tigre        | tigres
            gorilla          | gorille      | gorille      | gorille      | le gorille      | un gorille      | gorilles
            grizzly-bear     | ours         | ours         | grizzli      | le grizzli      | un grizzli      | grizzlis
            nile-crocodile   | crocodile    | crocodile    | crocodile    | le crocodile    | un crocodile    | crocodiles
            hippopotamus     | hippopotame  | hippopotame  | hippopotame  | l’hippopotame   | un hippopotame  | hippopotames
            african-elephant | elephant     | éléphant     | éléphant     | l’éléphant      | un éléphant     | éléphants
            hyena            | hyene        | hyène        | hyène        | la hyène        | une hyène       | hyènes
            jaguar           | jaguar       | jaguar       | jaguar       | le jaguar       | un jaguar       | jaguars
            leopard          | leopard      | léopard      | léopard      | le léopard      | un léopard      | léopards
            rhinoceros       | rhinoceros   | rhinocéros   | rhinocéros   | le rhinocéros   | un rhinocéros   | rhinocéros
            polar-bear       | ours-polaire | ours polaire | ours polaire | l’ours polaire  | un ours polaire | ours polaires
            orangutan        | orang-outan  | orang-outan  | orang-outan  | l’orang-outan   | un orang-outan  | orangs-outans
            chimpanzee       | chimpanze    | chimpanzé    | chimpanzé    | le chimpanzé    | un chimpanzé    | chimpanzés
        `),
        exact: {},
        address: (a, b) => `${a.address}-vs-${b.address}`,
        pair: (a, b) => `${a.asked} vs ${b.asked}`,
        question: (a, b) => `${a.asked} vs ${b.asked} : qui gagne ?`,
        title: (a, b) => `${a.asked} vs ${b.asked} : qui gagne le combat ?`,
        answer: (winner, loser, n) => `${winner.the} gagne ${n} combats sur 100 contre ${loser.the}.`,
        even: 'Match nul : chacun gagne 50 combats sur 100.',
        short: (winner, n) => `${winner.the} gagne ${n} fois sur 100`,
        shortEven: 'Match nul, 50 sur 100',
        takes: (weak, strong, n) => `Il faudrait ${n} ${weak.many} pour battre ${strong.one}.`,
        rest: ['Compare aussi leur poids et six notes de 0 à 100.', 'Avec tous les chiffres.'],
        numbers: 'Les chiffres, face à face',
        rows: { weight: 'Poids', length: 'Longueur', speed: 'Vitesse maximale', scores: 'Notes de 0 à 100', attack: 'Attaque', defense: 'Défense', agility: 'Agilité', stamina: 'Endurance', intelligence: 'Intelligence', special: 'Capacités spéciales' },
        measured: ['avec la queue', 'sans la queue', 'debout', 'tête et corps'],
        strengths: 'Les atouts de chacun',
        because: {
            attack: ['frappe un peu plus fort', 'frappe plus fort', 'frappe bien plus fort'],
            defense: ['encaisse un peu mieux', 'encaisse mieux', 'encaisse bien mieux'],
            agility: ['est un peu plus agile', 'est plus agile', 'est bien plus agile'],
            stamina: ['tient un peu plus longtemps', 'tient plus longtemps', 'tient bien plus longtemps'],
            intelligence: ['réfléchit un peu mieux', 'réfléchit mieux', 'réfléchit bien mieux'],
            special: ['a des capacités spéciales un peu meilleures', 'a de meilleures capacités spéciales', 'a des capacités spéciales bien meilleures'],
            speed: ['court un peu plus vite', 'court plus vite', 'court bien plus vite'],
            weight: ['pèse un peu plus lourd', 'pèse plus lourd'],
            times: (n) => `est ${n} fois plus lourd`
        },
        honest: 'C’est notre modèle qui l’a calculé, à partir des données de {animals} animaux. Aucun animal n’a dû se battre pour ça.',
        barely: (animal) => `Quel animal bat ${animal.the}, mais de justesse ?`,
        more: 'D’autres combats',
        all: `Voir les ${all} combats`,
        picture: 'Extreme Diff, le jeu de combats d’animaux',
        front: {
            title: `Qui gagne ? ${all} combats d’animaux, avec la réponse`,
            description: 'Lion contre tigre, gorille contre ours, lion contre hippopotame : qui gagne, combien de combats sur 100, et combien il en faudrait pour battre le plus fort.',
            heading: `Qui gagne ? ${all} combats d’animaux`,
            lead: 'Touche un combat pour voir les chiffres, et combien il en faudrait pour battre le plus fort.',
            turn: 'À toi de jouer'
        }
    },
    it: {
        animals: forms(`
            animal           | address     | asked       | name         | the              | one              | many
            african-lion     | leone       | leone       | leone        | il leone         | un leone         | leoni
            siberian-tiger   | tigre       | tigre       | tigre        | la tigre         | una tigre        | tigri
            gorilla          | gorilla     | gorilla     | gorilla      | il gorilla       | un gorilla       | gorilla
            grizzly-bear     | orso        | orso        | orso grizzly | l’orso grizzly   | un orso grizzly  | orsi grizzly
            nile-crocodile   | coccodrillo | coccodrillo | coccodrillo  | il coccodrillo   | un coccodrillo   | coccodrilli
            hippopotamus     | ippopotamo  | ippopotamo  | ippopotamo   | l’ippopotamo     | un ippopotamo    | ippopotami
            african-elephant | elefante    | elefante    | elefante     | l’elefante       | un elefante      | elefanti
            hyena            | iena        | iena        | iena         | la iena          | una iena         | iene
            jaguar           | giaguaro    | giaguaro    | giaguaro     | il giaguaro      | un giaguaro      | giaguari
            leopard          | leopardo    | leopardo    | leopardo     | il leopardo      | un leopardo      | leopardi
            rhinoceros       | rinoceronte | rinoceronte | rinoceronte  | il rinoceronte   | un rinoceronte   | rinoceronti
            polar-bear       | orso-polare | orso polare | orso polare  | l’orso polare    | un orso polare   | orsi polari
            orangutan        | orangotango | orangotango | orangotango  | l’orangotango    | un orangotango   | orangotanghi
            chimpanzee       | scimpanze   | scimpanzé   | scimpanzé    | lo scimpanzé     | uno scimpanzé    | scimpanzé
        `),
        exact: {},
        address: (a, b) => `${a.address}-contro-${b.address}`,
        pair: (a, b) => `${a.asked} contro ${b.asked}`,
        question: (a, b) => `${a.asked} contro ${b.asked}: chi vince?`,
        title: (a, b) => `${a.asked} contro ${b.asked}: chi vince lo scontro?`,
        answer: (winner, loser, n) => `${winner.the} vince ${n} scontri su 100 contro ${loser.the}.`,
        even: 'Pareggio: ognuno vince 50 scontri su 100.',
        short: (winner, n) => `Vince ${winner.the}, ${n} su 100`,
        shortEven: 'Pareggio, 50 su 100',
        takes: (weak, strong, n) => `Ci vorrebbero ${n} ${weak.many} per battere ${strong.one}.`,
        rest: ['Confronta anche il peso e sei punteggi da 0 a 100.', 'Con tutti i numeri.'],
        numbers: 'I numeri a confronto',
        rows: { weight: 'Peso', length: 'Lunghezza', speed: 'Velocità massima', scores: 'Punteggi da 0 a 100', attack: 'Attacco', defense: 'Difesa', agility: 'Agilità', stamina: 'Resistenza', intelligence: 'Intelligenza', special: 'Abilità speciali' },
        measured: ['con la coda', 'senza coda', 'in piedi', 'testa e corpo'],
        strengths: 'I punti forti di ciascuno',
        because: {
            attack: ['colpisce un po’ più forte', 'colpisce più forte', 'colpisce molto più forte'],
            defense: ['incassa un po’ meglio i colpi', 'incassa meglio i colpi', 'incassa molto meglio i colpi'],
            agility: ['è un po’ più agile', 'è più agile', 'è molto più agile'],
            stamina: ['resiste un po’ più a lungo', 'resiste più a lungo', 'resiste molto più a lungo'],
            intelligence: ['è un po’ più intelligente', 'è più intelligente', 'è molto più intelligente'],
            special: ['ha abilità speciali un po’ migliori', 'ha abilità speciali migliori', 'ha abilità speciali nettamente migliori'],
            speed: ['corre un po’ più veloce', 'corre più veloce', 'corre molto più veloce'],
            weight: ['pesa un po’ di più', 'pesa di più'],
            times: (n) => `pesa ${n} volte tanto`
        },
        honest: 'L’ha calcolato il nostro modello con i dati di {animals} animali. Nessun animale ha dovuto combattere per questo.',
        barely: (animal) => `Quale animale batte ${animal.the}, ma per un soffio?`,
        more: 'Altri scontri',
        all: `Vedi tutti i ${all} scontri`,
        picture: 'Extreme Diff, il gioco dei combattimenti tra animali',
        front: {
            title: `Chi vince? ${all} scontri tra animali, con la risposta`,
            description: 'Leone contro tigre, gorilla contro orso, leone contro ippopotamo: chi vince, quanti scontri su 100 e quanti ce ne vorrebbero per battere il più forte.',
            heading: `Chi vince? ${all} scontri tra animali`,
            lead: 'Tocca uno scontro per vedere i numeri e quanti ce ne vorrebbero per battere il più forte.',
            turn: 'Ora tocca a te'
        }
    },
    pl: {
        animals: forms(`
            animal           | address            | asked              | name               | with                    | beaten                 | one                            | many
            african-lion     | lew                | lew                | lew                | z lwem                  | lwa                    | jednego lwa                    | lwów
            siberian-tiger   | tygrys             | tygrys             | tygrys             | z tygrysem              | tygrysa                | jednego tygrysa                | tygrysów
            gorilla          | goryl              | goryl              | goryl              | z gorylem               | goryla                 | jednego goryla                 | goryli
            grizzly-bear     | niedzwiedz         | niedźwiedź         | niedźwiedź grizzly | z niedźwiedziem grizzly | niedźwiedzia grizzly   | jednego niedźwiedzia grizzly   | niedźwiedzi grizzly
            nile-crocodile   | krokodyl           | krokodyl           | krokodyl           | z krokodylem            | krokodyla              | jednego krokodyla              | krokodyli
            hippopotamus     | hipopotam          | hipopotam          | hipopotam          | z hipopotamem           | hipopotama             | jednego hipopotama             | hipopotamów
            african-elephant | slon               | słoń               | słoń               | ze słoniem              | słonia                 | jednego słonia                 | słoni
            hyena            | hiena              | hiena              | hiena              | z hieną                 | hienę                  | jedną hienę                    | hien
            jaguar           | jaguar             | jaguar             | jaguar             | z jaguarem              | jaguara                | jednego jaguara                | jaguarów
            leopard          | lampart            | lampart            | lampart            | z lampartem             | lamparta               | jednego lamparta               | lampartów
            rhinoceros       | nosorozec          | nosorożec          | nosorożec          | z nosorożcem            | nosorożca              | jednego nosorożca              | nosorożców
            polar-bear       | niedzwiedz-polarny | niedźwiedź polarny | niedźwiedź polarny | z niedźwiedziem polarnym | niedźwiedzia polarnego | jednego niedźwiedzia polarnego | niedźwiedzi polarnych
            orangutan        | orangutan          | orangutan          | orangutan          | z orangutanem           | orangutana             | jednego orangutana             | orangutanów
            chimpanzee       | szympans           | szympans           | szympans           | z szympansem            | szympansa              | jednego szympansa              | szympansów
        `),
        exact: {},
        address: (a, b) => `${a.address}-vs-${b.address}`,
        pair: (a, b) => `${a.asked} vs ${b.asked}`,
        question: (a, b) => `${a.asked} vs ${b.asked}: kto wygra?`,
        title: (a, b) => `${a.asked} vs ${b.asked}: kto wygra walkę?`,
        answer: (winner, loser, n) => `${winner.name} wygrywa ${loser.with} w ${n} na 100 walk.`,
        even: 'Remis: każdy wygrywa w 50 na 100 walk.',
        short: (winner, n) => `Wygrywa ${winner.name}, ${n} na 100`,
        shortEven: 'Remis, 50 na 100',
        takes: (weak, strong, n) => `Potrzeba ${n} ${weak.many}, żeby pokonać ${strong.one}.`,
        rest: ['Porównaj też ich wagę i sześć ocen od 0 do 100.', 'Zobacz wszystkie liczby.'],
        numbers: 'Porównanie w liczbach',
        rows: { weight: 'Waga', length: 'Długość', speed: 'Prędkość maksymalna', scores: 'Oceny od 0 do 100', attack: 'Atak', defense: 'Obrona', agility: 'Zwinność', stamina: 'Wytrzymałość', intelligence: 'Inteligencja', special: 'Zdolności specjalne' },
        measured: ['z ogonem', 'bez ogona', 'na stojąco', 'głowa i tułów'],
        strengths: 'Co za kim przemawia',
        because: {
            attack: ['uderza trochę mocniej', 'uderza mocniej', 'uderza dużo mocniej'],
            defense: ['zniesie trochę więcej ciosów', 'zniesie więcej ciosów', 'zniesie dużo więcej ciosów'],
            agility: ['porusza się trochę zwinniej', 'porusza się zwinniej', 'porusza się dużo zwinniej'],
            stamina: ['męczy się trochę wolniej', 'męczy się wolniej', 'męczy się dużo wolniej'],
            intelligence: ['ma trochę więcej sprytu', 'ma więcej sprytu', 'ma dużo więcej sprytu'],
            special: ['ma trochę lepsze zdolności specjalne', 'ma lepsze zdolności specjalne', 'ma dużo lepsze zdolności specjalne'],
            speed: ['biega trochę szybciej', 'biega szybciej', 'biega dużo szybciej'],
            weight: ['waży trochę więcej', 'waży więcej'],
            times: (n) => `waży ${n} ${n.includes(',') ? 'raza' : 'razy'} więcej`
        },
        honest: 'Wyliczył to nasz model na podstawie danych o {animals} zwierzętach. Żadne zwierzę nie musiało w tym celu walczyć.',
        barely: (animal) => `Jakie zwierzę pokona ${animal.beaten}, ale ledwo?`,
        more: 'Inne walki',
        all: `Zobacz wszystkie ${all} walk`,
        picture: 'Extreme Diff, gra o walkach zwierząt',
        front: {
            title: `Kto wygra? ${all} walk zwierząt z odpowiedziami`,
            description: 'Lew vs tygrys, goryl vs niedźwiedź, lew vs hipopotam: kto wygrywa, ile walk na 100 i ilu słabszych potrzeba, żeby pokonać silniejszego.',
            heading: `Kto wygra? ${all} walk zwierząt`,
            lead: 'Wybierz walkę, a zobaczysz wszystkie liczby i to, ilu słabszych potrzeba, żeby pokonać silniejszego.',
            turn: 'Teraz twoja kolej'
        }
    },
    pt: {
        animals: forms(`
            animal           | address     | asked       | name         | the            | beaten          | one             | many
            african-lion     | leao        | leão        | leão         | o leão         | do leão         | um leão         | leões
            siberian-tiger   | tigre       | tigre       | tigre        | o tigre        | do tigre        | um tigre        | tigres
            gorilla          | gorila      | gorila      | gorila       | o gorila       | do gorila       | um gorila       | gorilas
            grizzly-bear     | urso        | urso        | urso grizzly | o urso grizzly | do urso grizzly | um urso grizzly | ursos grizzly
            nile-crocodile   | crocodilo   | crocodilo   | crocodilo    | o crocodilo    | do crocodilo    | um crocodilo    | crocodilos
            hippopotamus     | hipopotamo  | hipopótamo  | hipopótamo   | o hipopótamo   | do hipopótamo   | um hipopótamo   | hipopótamos
            african-elephant | elefante    | elefante    | elefante     | o elefante     | do elefante     | um elefante     | elefantes
            hyena            | hiena       | hiena       | hiena        | a hiena        | da hiena        | uma hiena       | hienas
            jaguar           | onca        | onça        | onça         | a onça         | da onça         | uma onça        | onças
            leopard          | leopardo    | leopardo    | leopardo     | o leopardo     | do leopardo     | um leopardo     | leopardos
            rhinoceros       | rinoceronte | rinoceronte | rinoceronte  | o rinoceronte  | do rinoceronte  | um rinoceronte  | rinocerontes
            polar-bear       | urso-polar  | urso-polar  | urso-polar   | o urso-polar   | do urso-polar   | um urso-polar   | ursos-polares
            orangutan        | orangotango | orangotango | orangotango  | o orangotango  | do orangotango  | um orangotango  | orangotangos
            chimpanzee       | chimpanze   | chimpanzé   | chimpanzé    | o chimpanzé    | do chimpanzé    | um chimpanzé    | chimpanzés
        `),
        exact: { 'grizzly-bear': 'urso-cinzento (grizzly)' },
        address: (a, b) => `${a.address}-vs-${b.address}`,
        pair: (a, b) => `${a.asked} vs. ${b.asked}`,
        question: (a, b) => `${a.asked} vs. ${b.asked}: quem ganha?`,
        title: (a, b) => `${a.asked} vs. ${b.asked}: quem ganha a luta?`,
        answer: (winner, loser, n) => `${winner.the} ganha ${loser.beaten} em ${n} de cada 100 lutas.`,
        even: 'Empate: cada um ganha 50 de cada 100 lutas.',
        short: (winner, n) => `${winner.the} ganha ${n} de 100`,
        shortEven: 'Empate, 50 de 100',
        takes: (weak, strong, n) => `Seria preciso juntar ${n} ${weak.many} para vencer ${strong.one}.`,
        rest: ['Compare também o peso e seis notas de 0 a 100.', 'Veja todos os números.'],
        numbers: 'Os números, lado a lado',
        rows: { weight: 'Peso', length: 'Comprimento', speed: 'Velocidade máxima', scores: 'Notas de 0 a 100', attack: 'Ataque', defense: 'Defesa', agility: 'Agilidade', stamina: 'Resistência', intelligence: 'Inteligência', special: 'Habilidades especiais' },
        measured: ['com a cauda', 'sem a cauda', 'em pé', 'cabeça e corpo'],
        strengths: 'O que cada um tem a favor',
        because: {
            attack: ['bate um pouco mais forte', 'bate mais forte', 'bate muito mais forte'],
            defense: ['aguenta um pouco mais de pancada', 'aguenta mais pancada', 'aguenta muito mais pancada'],
            agility: ['é um pouco mais ágil', 'é mais ágil', 'é muito mais ágil'],
            stamina: ['demora um pouco mais pra cansar', 'demora mais pra cansar', 'demora muito mais pra cansar'],
            intelligence: ['é um pouco mais inteligente', 'é mais inteligente', 'é muito mais inteligente'],
            special: ['tem habilidades especiais um pouco melhores', 'tem habilidades especiais melhores', 'tem habilidades especiais muito melhores'],
            speed: ['corre um pouco mais rápido', 'corre mais rápido', 'corre muito mais rápido'],
            weight: ['pesa um pouco mais', 'pesa mais'],
            times: (n) => `pesa ${n} vezes mais`
        },
        honest: 'Quem calculou foi o nosso modelo, com os dados de {animals} animais. Nenhum animal precisou lutar pra isso.',
        barely: (animal) => `Que animal ganha ${animal.beaten}, mas por muito pouco?`,
        more: 'Mais lutas',
        all: `Ver as ${all} lutas`,
        picture: 'Extreme Diff, o jogo de lutas entre animais',
        front: {
            title: `Quem ganha? ${all} lutas de animais, com a resposta`,
            description: 'Leão contra tigre, gorila contra urso, leão contra hipopótamo: quem ganha, em quantas de cada 100 lutas, e quantos seriam precisos para vencer o mais forte.',
            heading: `Quem ganha? ${all} lutas de animais`,
            lead: 'Toque numa luta para ver os números e quantos seriam precisos para vencer o mais forte.',
            turn: 'Agora é a sua vez'
        }
    },
    ru: {
        animals: forms(`
            animal           | address      | enemy           | asked         | against         | name          | beaten          | one                    | few            | many
            african-lion     | lev          | lva             | лев           | льва            | лев           | льва            | одного льва            | льва           | львов
            siberian-tiger   | tigr         | tigra           | тигр          | тигра           | тигр          | тигра           | одного тигра           | тигра          | тигров
            gorilla          | gorilla      | gorilly         | горилла       | гориллы         | горилла       | гориллу         | одну гориллу           | гориллы        | горилл
            grizzly-bear     | medved       | medvedya        | медведь       | медведя         | гризли        | гризли          | одного гризли          | гризли         | гризли
            nile-crocodile   | krokodil     | krokodila       | крокодил      | крокодила       | крокодил      | крокодила       | одного крокодила       | крокодила      | крокодилов
            hippopotamus     | begemot      | begemota        | бегемот       | бегемота        | бегемот       | бегемота        | одного бегемота        | бегемота       | бегемотов
            african-elephant | slon         | slona           | слон          | слона           | слон          | слона           | одного слона           | слона          | слонов
            hyena            | giena        | gieny           | гиена         | гиены           | гиена         | гиену           | одну гиену             | гиены          | гиен
            jaguar           | yaguar       | yaguara         | ягуар         | ягуара          | ягуар         | ягуара          | одного ягуара          | ягуара         | ягуаров
            leopard          | leopard      | leoparda        | леопард       | леопарда        | леопард       | леопарда        | одного леопарда        | леопарда       | леопардов
            rhinoceros       | nosorog      | nosoroga        | носорог       | носорога        | носорог       | носорога        | одного носорога        | носорога       | носорогов
            polar-bear       | belyy-medved | belogo-medvedya | белый медведь | белого медведя  | белый медведь | белого медведя  | одного белого медведя  | белых медведя  | белых медведей
            orangutan        | orangutan    | orangutana      | орангутан     | орангутана      | орангутан     | орангутана      | одного орангутана      | орангутана     | орангутанов
            chimpanzee       | shimpanze    | shimpanze       | шимпанзе      | шимпанзе        | шимпанзе      | шимпанзе        | одного шимпанзе        | шимпанзе       | шимпанзе
        `),
        exact: {},
        address: (a, b) => `${a.address}-protiv-${b.enemy}`,
        pair: (a, b) => `${a.asked} против ${b.against}`,
        question: (a, b) => `кто сильнее: ${a.asked} или ${b.asked}?`,
        title: (a, b) => `${a.asked} против ${b.against}: кто сильнее?`,
        answer: (winner, loser, n) => `${winner.name} побеждает ${loser.beaten} в ${n} из 100 боёв.`,
        even: 'Ничья: каждый побеждает в 50 из 100 боёв.',
        short: (winner, n) => `Побеждает ${winner.name}, ${n} из 100`,
        shortEven: 'Ничья, 50 из 100',
        takes: (weak, strong, n) => `Чтобы победить ${strong.one}, нужно ${n} ${weak[new Intl.PluralRules('ru').select(n)] || weak.few}.`,
        rest: ['Сравни их вес и шесть оценок от 0 до 100.', 'Все цифры рядом.'],
        numbers: 'Сравнение в цифрах',
        rows: { weight: 'Вес', length: 'Длина', speed: 'Макс. скорость', scores: 'Оценки от 0 до 100', attack: 'Атака', defense: 'Защита', agility: 'Ловкость', stamina: 'Выносливость', intelligence: 'Интеллект', special: 'Особые способности' },
        measured: ['с хвостом', 'без хвоста', 'стоя', 'голова и тело'],
        strengths: 'Кто в чём сильнее',
        because: {
            attack: ['бьёт чуть сильнее', 'бьёт сильнее', 'бьёт намного сильнее'],
            defense: ['чуть лучше держит удар', 'лучше держит удар', 'намного лучше держит удар'],
            agility: ['чуть ловчее', 'ловчее', 'намного ловчее'],
            stamina: ['чуть выносливее', 'выносливее', 'намного выносливее'],
            intelligence: ['чуть умнее', 'умнее', 'намного умнее'],
            special: ['особые способности чуть лучше', 'особые способности лучше', 'особые способности намного лучше'],
            speed: ['бегает чуть быстрее', 'бегает быстрее', 'бегает намного быстрее'],
            weight: ['чуть тяжелее', 'тяжелее'],
            times: (n) => `тяжелее в ${n} ${/,|(^|[^1])[234]$/.test(n) ? 'раза' : 'раз'}`
        },
        honest: 'Это посчитала наша модель по данным о {animals} животных. Ни одному животному не пришлось драться.',
        barely: (animal) => `Какое животное победит ${animal.beaten}, но еле-еле?`,
        more: 'Другие бои',
        all: `Все ${all} боёв`,
        picture: 'Extreme Diff, игра про бои животных',
        front: {
            title: `Кто сильнее? ${all} боёв животных с ответами`,
            description: 'Лев против тигра, горилла против медведя, лев против бегемота: кто побеждает, в скольких боях из 100 и сколько слабых нужно, чтобы победить сильного.',
            heading: `Кто сильнее? ${all} боёв животных`,
            lead: 'Выбери бой: внутри все цифры и ответ, сколько слабых нужно, чтобы победить одного сильного.',
            turn: 'Теперь твоя очередь'
        }
    },
    ja: {
        animals: forms(`
            animal           | address      | asked            | name
            african-lion     | raion        | ライオン         | ライオン
            siberian-tiger   | tora         | トラ             | トラ
            gorilla          | gorira       | ゴリラ           | ゴリラ
            grizzly-bear     | kuma         | クマ             | グリズリー
            nile-crocodile   | wani         | ワニ             | ワニ
            hippopotamus     | kaba         | カバ             | カバ
            african-elephant | zou          | ゾウ             | ゾウ
            hyena            | haiena       | ハイエナ         | ハイエナ
            jaguar           | jaga         | ジャガー         | ジャガー
            leopard          | hyou         | ヒョウ           | ヒョウ
            rhinoceros       | sai          | サイ             | サイ
            polar-bear       | hokkyokuguma | ホッキョクグマ   | ホッキョクグマ
            orangutan        | oranutan     | オランウータン   | オランウータン
            chimpanzee       | chinpanji    | チンパンジー     | チンパンジー
        `),
        exact: { 'grizzly-bear': 'ハイイログマ（グリズリー）', 'african-lion': 'アフリカ\u200Bライオン' }, // breaks there in a narrow table
        address: (a, b) => `${a.address}-vs-${b.address}`,
        pair: (a, b) => `${a.asked} vs ${b.asked}`,
        question: (a, b) => `${a.asked} vs ${b.asked}：どっちが強い？`,
        title: (a, b) => `${a.asked} vs ${b.asked}：戦ったらどっちが強い？`,
        answer: (winner, loser, n) => `100回戦えば、${n}回は${winner.name}の勝ち。`,
        even: '引き分け。100回戦えば、どちらも50回ずつ勝ちます。',
        short: (winner, n) => `${winner.name}の勝ち（100回中${n}回）`,
        shortEven: '引き分け（50回ずつ）',
        takes: (weak, strong, n) => `${strong.name}1頭に勝つには、${weak.name}が${n}頭必要。`,
        rest: ['体重や攻撃力など、数字でも比べられます。', '数字でも比べられます。'],
        numbers: '数字で比べると',
        rows: { weight: '体重', length: '長さ', speed: '最高速度', scores: '能力（100点満点）', attack: '攻撃力', defense: '防御力', agility: '素早さ', stamina: 'スタミナ', intelligence: '賢さ', special: '特殊能力' },
        measured: ['尾を含む', '尾は含まず', '立った高さ', '頭と胴'],
        strengths: 'それぞれの強み',
        because: {
            attack: ['攻撃力が少し高い', '攻撃力が高い', '攻撃力がずっと高い'],
            defense: ['防御力が少し高い', '防御力が高い', '防御力がずっと高い'],
            agility: ['少し素早い', '素早い', 'ずっと素早い'],
            stamina: ['スタミナが少し多い', 'スタミナが多い', 'スタミナがずっと多い'],
            intelligence: ['少し賢い', '賢い', 'ずっと賢い'],
            special: ['特殊能力が少し強い', '特殊能力が強い', '特殊能力がずっと強い'],
            speed: ['足が少し速い', '足が速い', '足がずっと速い'],
            weight: ['体重が少し重い', '体重が重い'],
            times: (n) => `体重が${n}倍`
        },
        honest: '{animals}種の動物のデータをもとに、私たちのモデルが計算した結果です。実際に動物を戦わせたわけではありません。',
        barely: (animal) => `${animal.name}にギリギリで勝てる動物は？`,
        more: 'ほかの対決',
        all: `${all}の対決をすべて見る`,
        picture: '動物バトルゲーム「Extreme Diff」',
        front: {
            title: `どっちが強い？動物対決${all}選（答えつき）`,
            description: `ライオン vs トラ、ゴリラ vs クマ、ライオン vs カバ。100回戦ったら何回勝つのか、何頭いれば強いほうに勝てるのか、${all}の対決の答えをまとめました。`,
            heading: `どっちが強い？動物対決${all}選`,
            lead: '対決を選ぶと、くわしい数字と、何頭いれば強いほうに勝てるかがわかります。',
            turn: '次はあなたの番'
        }
    }
};

// Where a fight is in a language, or without one its front page.
export const pathOf = (code, fight) => `/${code}${fight ? `/${ABROAD[code].address(...fight.map((slug) => ABROAD[code].animals[slug]))}` : ''}`;

// Every sentence starts with a capital letter, and in French no "?" or ":" starts a line on its own.
export const sentence = (code, text) => (text[0].toLocaleUpperCase(code) + text.slice(1)).replace(/ (?=[?:!])/g, '\u00A0').replaceAll("'", '’');

// A measurement of an animal, or 0 when we don't have it or aren't sure of it.
// How tall a gorilla stands is the only length its report has (LENGTHS says so next to it). Our other pages call it a height.
const numberOf = (animal, key) => animal[key] ?? (key === 'length_cm' && LENGTHS[animal.slug] === 2 ? animal.height_cm : 0);
export const known = (animal, key) => (numberOf(animal, key) > 0 && !animal.profile?.unverifiedFacts?.includes(key) ? numberOf(animal, key) : 0);

// What speaks for `me`, the weightiest first: the ratings the way the model counts them (`factors`), its weight, and last
// how fast it runs. Below 5 points it's a little, from 15 on it's a lot.
export function strengths(code, me, other, factors) {
    const { because } = ABROAD[code];
    const times = (key) => (known(me, key) && known(other, key) ? known(me, key) / known(other, key) : 0);
    const list = factors.map(({ key, contribution }) => ({ key, gap: me[key] - other[key], counts: Math.abs(contribution) }))
        .filter(({ gap }) => gap > 0)
        .map(({ key, gap, counts }) => ({ said: because[key][gap < 5 ? 0 : gap < 15 ? 1 : 2], counts }));
    const heavier = times('weight_kg');
    if (heavier >= 1.1) list.push({ said: because.weight[heavier < 1.2 ? 0 : 1], counts: 12 * Math.log10(heavier) });
    if (heavier >= 1.5) list.at(-1).said = because.times(heavier.toLocaleString(code, { maximumFractionDigits: heavier < 10 ? 1 : 0 }));
    list.sort((a, b) => b.counts - a.counts);
    const faster = times('speed_mps');
    if (faster >= 1.1) list.push({ said: because.speed[faster < 1.2 ? 0 : faster < 1.5 ? 1 : 2] });
    return list.slice(0, 5).map(({ said }) => sentence(code, said));
}
