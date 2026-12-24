// !fight in a chat that speaks another language: ?lang=de in the bot's line (lib/chat-fight.mjs). The animals' names are
// data/tongues/<language>.json's. Every line is built so that a bare name and any number fit: "Sieger: Löwe, noch 55 HP."
// `people`, `me`, `versus` and `articles` are what somebody types, without accents.
import { folded } from './tongue-finder.mjs';

const ru = (count) => (count % 10 > 1 && count % 10 < 5 && Math.floor(count % 100 / 10) !== 1 ? 'человека' : 'человек');

export const FIGHT_TONGUES = Object.freeze({
    de: {
        yours: 'Dein Tier heute: {animal}.', has: 'Tier des Tages für {name}: {animal}.', them: '{name}: {animal}.', rival: 'Gegner: {animal}.', beat: 'Wer im Chat kann es schlagen?',
        won: 'Sieger: {animal}, noch {n} HP.', often: 'Sieger: {animal}, in {n} von 100 Kämpfen.', tie: 'Unentschieden.', unknown: 'Eins der Tiere kenne ich nicht.',
        help: 'Probier: gorilla vs löwe, 100 menschen vs 1 gorilla oder @name.', busy: 'Die Arena macht kurz Pause. Versuch es gleich noch mal.',
        human: () => 'Menschen', one: 'Mensch', people: 'mensch menschen mann manner maenner leute typ typen person personen', me: 'ich mich mir', versus: 'gegen oder',
        articles: 'ein eine einen einem einer der die das den dem'
    },
    es: {
        yours: 'Tu animal de hoy: {animal}.', has: 'Animal de hoy de {name}: {animal}.', them: '{name}: {animal}.', rival: 'Rival: {animal}.', beat: '¿Quién del chat puede ganarle?',
        won: 'Gana: {animal}, {n} HP al final.', often: 'Gana: {animal}, en {n} de cada 100 peleas.', tie: 'Empate.', unknown: 'No conozco uno de esos animales.',
        help: 'Prueba: gorila vs león, 100 humanos vs 1 gorila o @nombre.', busy: 'La arena está en pausa. Prueba otra vez en un momento.',
        human: () => 'humanos', one: 'Humano', people: 'humano humanos hombre hombres tio tios tipo tipos persona personas', me: 'yo mi', versus: 'contra o',
        articles: 'un una el la los las'
    },
    fr: {
        yours: 'Ton animal du jour : {animal}.', has: 'Animal du jour de {name} : {animal}.', them: '{name} : {animal}.', rival: 'Adversaire : {animal}.', beat: 'Qui dans le tchat peut le battre ?',
        won: 'Vainqueur : {animal}, {n} HP à la fin.', often: 'Vainqueur : {animal}, dans {n} combats sur 100.', tie: 'Égalité.', unknown: 'Je ne connais pas l’un de ces animaux.',
        help: 'Essaie : gorille vs lion, 100 humains vs 1 gorille ou @pseudo.', busy: 'L’arène fait une petite pause. Réessaie dans un instant.',
        human: () => 'humains', one: 'Humain', people: 'humain humains homme hommes mec mecs gars gens personne personnes', me: 'moi', versus: 'contre ou',
        articles: 'un une le la les l des du d'
    },
    it: {
        yours: 'Il tuo animale di oggi: {animal}.', has: 'Animale di oggi di {name}: {animal}.', them: '{name}: {animal}.', rival: 'Avversario: {animal}.', beat: 'Chi in chat può batterlo?',
        won: 'Vince: {animal}, HP rimasti: {n}.', often: 'Vince: {animal}, in {n} scontri su 100.', tie: 'Pareggio.', unknown: 'Non conosco uno di questi animali.',
        help: 'Prova: gorilla vs leone, 100 umani vs 1 gorilla o @nome.', busy: 'L’arena è in pausa. Riprova tra poco.',
        human: () => 'umani', one: 'Umano', people: 'umano umani uomo uomini persona persone tizio tizi', me: 'io me', versus: 'contro o oppure',
        articles: 'un uno una il lo la i gli le l'
    },
    pl: {
        yours: 'Twoje zwierzę na dziś: {animal}.', has: 'Zwierzę na dziś dla {name}: {animal}.', them: '{name}: {animal}.', rival: 'Przeciwnik: {animal}.', beat: 'Kto na czacie je pokona?',
        won: 'Wygrywa: {animal}, zostało {n} HP.', often: 'Wygrywa: {animal}, w {n} walkach na 100.', tie: 'Remis.', unknown: 'Nie znam jednego z tych zwierząt.',
        help: 'Spróbuj: goryl vs lew, 100 ludzi vs 1 goryl albo @nick.', busy: 'Arena ma krótką przerwę. Spróbuj za chwilę.',
        human: () => 'ludzi', one: 'Człowiek', people: 'czlowiek ludzie ludzi facet faceci facetow mezczyzna mezczyzni mezczyzn osoba osoby osob', me: 'ja mnie', versus: 'kontra przeciw przeciwko czy albo',
        articles: 'jeden jedna'
    },
    pt: {
        yours: 'Seu animal de hoje: {animal}.', has: 'Animal de hoje de {name}: {animal}.', them: '{name}: {animal}.', rival: 'Adversário: {animal}.', beat: 'Quem do chat consegue vencer?',
        won: 'Vence: {animal}, {n} HP no fim.', often: 'Vence: {animal}, em {n} de cada 100 lutas.', tie: 'Empate.', unknown: 'Não conheço um desses animais.',
        help: 'Tente: gorila vs leão, 100 humanos vs 1 gorila ou @nome.', busy: 'A arena está em pausa. Tente de novo daqui a pouco.',
        human: () => 'humanos', one: 'Humano', people: 'humano humanos homem homens cara caras pessoa pessoas', me: 'eu mim', versus: 'contra ou',
        articles: 'um uma o a os as'
    },
    ru: {
        yours: 'Твой зверь на сегодня: {animal}.', has: 'Сегодня у {name}: {animal}.', them: '{name}: {animal}.', rival: 'Соперник: {animal}.', beat: 'Кто в чате его победит?',
        won: 'Побеждает: {animal}, осталось {n} HP.', often: 'Побеждает: {animal}, побед из 100: {n}.', tie: 'Ничья.', unknown: 'Одного из этих животных я не знаю.',
        help: 'Попробуй: горилла vs лев, 100 человек vs 1 горилла или @ник.', busy: 'Арена на паузе. Попробуй чуть позже.',
        human: ru, one: 'Человек', people: 'человек человека люди людей мужик мужика мужиков мужчина мужчины мужчин', me: 'я меня', versus: 'против или',
        articles: 'один одна'
    }
});

// The bot says it about a real person, and there a wolverine is a glutton, a harpy a nasty woman, a badger an idiot
// (French), a rabbit a coward (Italian) and a coconut crab a palm thief. Whoever would get one gets the next in the list.
const NEVER_DEALT = 'wolverine goose bighorn-sheep musk-ox porcupine markhor tasmanian-devil harpy-eagle';
const NOR = { de: 'coconut-crab', es: 'rabbit ladybug secretary-bird', fr: 'badger', it: 'rabbit', pl: 'moose secretary-bird', pt: 'badger secretary-bird', ru: 'ibex reindeer arctic-fox puffin ladybug coconut-crab' };

export const fightTongue = (tag) => {
    const code = String(tag || '').toLowerCase().split('-')[0];
    return Object.hasOwn(FIGHT_TONGUES, code) ? code : 'en';
};
const list = (words) => new Set(words.split(' ').map(folded));
export function fightWords(code) {
    const lines = FIGHT_TONGUES[code];
    return {
        lines, fold: folded, people: list(lines.people), me: list(lines.me),
        versus: new RegExp(`\\s+(?:vs?|versus|against|or|x|${lines.versus.split(' ').join('|')})\\.?\\s+|\\s*,\\s*`, 'iu'),
        article: new RegExp(`^(?:${lines.articles.split(' ').join('|')})\\s+`, 'u'),
        never: new Set(`${NEVER_DEALT} ${NOR[code]}`.split(' ')),
        fill: (line, values = {}) => lines[line].replace(/\{(\w+)\}/g, (_, gap) => values[gap] ?? '')
    };
}
