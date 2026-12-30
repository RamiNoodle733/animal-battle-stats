import { plural } from '../../../lib/animal-label.mjs';

// Keep proper adjectives in the site's English animal names.
const common = name => name.replace(/[A-Z][a-z]+/g, word =>
    /^(African|American|Asian|Asiatic|Australian|Arctic|Antarctic|Atlantic|Amazon|Bengal|California|Canadian|Chinese|European|Galapagos|German|Indian|Indo|Japanese|Komodo|Malayan|Mexican|Nile|Pacific|Persian|Philippine|Russian|Siberian|Sumatran|Tasmanian)$/.test(word) ? word : word.toLowerCase());

const words = {
    en: {
        buttons: ['FIGHT', 'Watch the fight', 'Show the answer', 'Fewer', 'More', 'How many'],
        verdict: ['Not enough.', 'Just enough.', 'Not even 1,000 of them.'],
        ask: (w, s) => `How many ${plural(common(w.name))} beat one ${common(s.name)}?`,
        answer: (w, s, n) => `It takes ${n} ${plural(common(w.name))} to beat one ${common(s.name)} in our battle calc.`,
        score: (group, p, n) => `${group} ${n === 1 ? 'wins' : 'win'} ${p === '<1' ? 'less than 1 time' : p === '>99' ? 'more than 99 times' : p === 1 ? '1 time' : p + ' times'} out of 100.`,
        over: (group, extra) => `${group}: that's ${extra} more than it takes.`
    },
    de: {
        buttons: ['KÄMPFEN', 'Kampf ansehen', 'Antwort zeigen', 'Weniger', 'Mehr', 'Anzahl'],
        verdict: ['Zu wenig.', 'Genau genug.', 'Nicht einmal 1.000 reichen.'],
        ask: (w, s) => `Wie viele ${w.many} braucht man, um ${s.one} zu schlagen?`,
        score: (g, p) => `${g}: ${p} von 100 Kämpfen gewonnen.`,
        over: (g, d) => `${g}: Das sind ${d} mehr als nötig.`
    },
    es: {
        buttons: ['LUCHAR', 'Ver la pelea', 'Ver la respuesta', 'Menos', 'Más', 'Cantidad'],
        verdict: ['No basta.', 'Justo lo necesario.', 'Ni con 1.000 basta.'],
        ask: (w, s) => `¿Cuánt${w.the.startsWith('la ') ? 'as' : 'os'} ${w.many} hacen falta para ganarle ${s.one}?`,
        score: (g, p) => `${g}: ${p} de 100 peleas ganadas.`,
        over: (g, d) => `${g}: sobran ${d}.`
    },
    fr: {
        buttons: ['COMBATTRE', 'Voir le combat', 'Voir la réponse', 'Moins', 'Plus', 'Nombre'],
        verdict: ['Pas assez.', 'Juste assez.', 'Même 1 000 ne suffisent pas.'],
        ask: (w, s) => `Combien ${w.the.startsWith('l’') ? 'd’' : 'de '}${w.many} faut-il pour battre ${s.one}\u00a0?`,
        score: (g, p) => `${g}\u00a0: ${p} ${p === 1 || p === '<1' ? 'victoire' : 'victoires'} sur 100.`,
        over: (g, d) => `${g}\u00a0: ${d} de plus que nécessaire.`
    },
    it: {
        buttons: ['COMBATTI', 'Guarda lo scontro', 'Mostra la risposta', 'Meno', 'Più', 'Numero'],
        verdict: ['Non basta.', 'Basta proprio così.', 'Non bastano nemmeno 1.000.'],
        ask: (w, s) => `Quant${w.the.startsWith('la ') ? 'e' : 'i'} ${w.many} servono per battere ${s.one}?`,
        score: (g, p) => `${g}: ${p} vittorie su 100.`,
        over: (g, d) => `${g}: ${d} in più del necessario.`
    },
    pl: {
        buttons: ['WALCZ', 'Obejrzyj walkę', 'Pokaż odpowiedź', 'Mniej', 'Więcej', 'Liczba'],
        verdict: ['Za mało.', 'W sam raz.', 'Nawet 1000 nie wystarczy.'],
        ask: (w, s) => `Ile ${w.many} potrzeba, żeby pokonać ${s.one}?`,
        score: (g, p) => `${g}: wygrywa w ${p} na 100 walk.`,
        over: (g, d) => `${g}: o ${d} za dużo.`
    },
    pt: {
        buttons: ['LUTAR', 'Ver a luta', 'Ver a resposta', 'Menos', 'Mais', 'Quantidade'],
        verdict: ['Não basta.', 'Na medida certa.', 'Nem 1.000 bastam.'],
        ask: (w, s) => `Quant${w.the.startsWith('a ') ? 'as' : 'os'} ${w.many} são necessári${w.the.startsWith('a ') ? 'as' : 'os'} para vencer ${s.one}?`,
        score: (g, p) => `${g}: ${p} vitórias em 100 lutas.`,
        over: (g, d) => `${g}: ${d} a mais do que o necessário.`
    },
    ru: {
        buttons: ['В БОЙ', 'Смотреть бой', 'Показать ответ', 'Меньше', 'Больше', 'Количество'],
        verdict: ['Мало.', 'В самый раз.', 'Даже 1 000 не хватит.'],
        ask: (w, s) => `Сколько ${w.many} нужно, чтобы победить ${s.one}?`,
        score: (g, p) => `${g}. Побед: ${p} из 100.`,
        over: (g, d) => `${g}: на ${d} больше, чем нужно.`
    },
    ja: {
        buttons: ['戦う', '対決を見る', '答えを見る', '減らす', '増やす', '頭数'],
        verdict: ['まだ足りない。', 'ぴったり！', '1,000頭でも勝てない。'],
        ask: (w, s) => `${s.name}1頭に勝つには、${w.name}が何頭必要？`,
        score: (g, p) => `${g}は100回中${p}回勝つ。`,
        over: (g, d) => `${g}は必要な数より${d}頭多い。`
    }
};

export function question({ weak, strong, need }, code = 'en', language) {
    const { buttons, ask, answer, verdict } = words[code];
    const [w, s] = [weak, strong].map(animal => language ? language.animals[animal.slug] : animal);
    return { buttons, heading: ask(w, s), answer: need ? (answer || language.takes)(w, s, need) : verdict[2] };
}

export function resultText(code, name, n, percent, need) {
    const { score, over, verdict } = words[code];
    const group = code === 'en' ? `${n} ${n === 1 ? common(name) : plural(common(name))}`
        : code === 'ja' ? `${name}${n}頭` : `${n} × ${name}`;
    if (need && n > need) return [over(group, n - need), ''];
    const p = percent === 0 ? '<1' : percent === 100 ? '>99' : percent;
    const ending = !need ? verdict[2] : verdict[Number(n === need)];
    return [score(group, p, n), ending];
}
