// Leaderboard categories for /rankings/<slug>. Stat categories use the 0-100
// ratings; measurement categories only include animals with a real value.
import { animals, fmtWeight, fmtSpeed, fmtBite, fmtLength, fmtScore } from './catalog.js';

const ALL_CATEGORIES = [
    { slug: 'strongest', key: 'attack', label: 'Strongest animals', stat: 'Attack', cls: 'stat-atk',
      question: 'What is the strongest animal in the world?', by: 'by how hard they hit',
      intro: 'Ranked by attack: raw damage from bites, claws, horns, tusks, venom, constriction and sheer mass.',
      value: (a) => a.attack, show: (a) => fmtScore(a.attack) },
    { slug: 'toughest', key: 'defense', label: 'Toughest animals', stat: 'Defense', cls: 'stat-def',
      question: 'What is the toughest animal in the world?', by: 'by how much they can take',
      intro: 'Ranked by defense: armor, hide, shells, body mass and the ability to keep fighting after taking hits.',
      value: (a) => a.defense, show: (a) => fmtScore(a.defense) },
    { slug: 'most-agile', key: 'agility', label: 'Most agile animals', stat: 'Agility', cls: 'stat-agi',
      question: 'What is the most agile animal in the world?', by: 'by agility',
      intro: 'Ranked by agility: acceleration, reflexes, balance and evasion. Top speed alone does not count as agility.',
      value: (a) => a.agility, show: (a) => fmtScore(a.agility) },
    { slug: 'most-stamina', key: 'stamina', label: 'Animals with the most stamina', stat: 'Stamina', cls: 'stat-sta',
      question: 'Which animal has the most stamina?', by: 'by how long they keep going',
      intro: 'Ranked by stamina: how long an animal can keep chasing, swimming, flying or fighting at full effort.',
      value: (a) => a.stamina, show: (a) => fmtScore(a.stamina) },
    { slug: 'smartest', key: 'intelligence', label: 'Smartest animals', stat: 'Intelligence', cls: 'stat-int',
      question: 'What is the smartest animal in the world?', by: 'by intelligence',
      intro: 'Ranked by intelligence: problem solving, learning, tactics, memory and social coordination.',
      value: (a) => a.intelligence, show: (a) => fmtScore(a.intelligence) },
    { slug: 'best-special-abilities', key: 'special', label: 'Animals with the best special abilities', stat: 'Special', cls: 'stat-spl',
      question: 'Which animal has the best special ability?', by: 'from venom to electric shocks',
      intro: 'Ranked by special: venom, electricity, echolocation, camouflage and other matchup-changing biology.',
      value: (a) => a.special, show: (a) => fmtScore(a.special) },
    { slug: 'heaviest', key: 'weight_kg', label: 'Heaviest animals', stat: 'Weight', cls: 'stat-def', measurement: true,
      question: 'What is the heaviest animal in the world?', by: 'by weight',
      intro: 'Ranked by typical adult body mass of the specimen each profile is rated on.',
      value: (a) => Number(a.weight_kg) || 0, show: (a) => fmtWeight(a.weight_kg)?.metric },
    { slug: 'fastest', key: 'speed_mps', label: 'Fastest animals', stat: 'Top speed', cls: 'stat-agi', measurement: true,
      question: 'What is the fastest animal in the world?', by: 'by top speed',
      intro: "Ranked by published top speed: timed or tracked in a study where one exists, otherwise as reported by a study, zoo or wildlife agency. Each animal's page names its source. Animals with no reliable figure are left out rather than guessed.",
      faq: [{ q: 'Why is the peregrine falcon not at 389 km/h?', a: "The often-quoted 389 km/h (242 mph) comes from experimental dives in 1999 by falconer Ken Franklin's trained falcon, measured with a skydiver's altimeter chip on its tail feathers and filmed for a National Geographic Explorer documentary. Some ornithologists doubted the dives recreated natural conditions, as they started higher than peregrines normally dive from (Guinness World Records). This ranking uses the 320 km/h that a study of its diving flight gives (Ponitz et al. 2014). The fastest wild one that radar followed did 184 km/h (Peter & Kestenholz 1998), and a trained gyrfalcon reached 209 km/h (Tucker, Cade & Tucker 1998)." }],
      value: (a) => Number(a.speed_mps) || 0, show: (a) => fmtSpeed(a.speed_mps)?.metric },
    { slug: 'strongest-bite', key: 'bite_force_n', label: 'Strongest bite force', stat: 'Bite force', cls: 'stat-atk', measurement: true,
      question: 'Which animal has the strongest bite?', by: 'by bite force',
      intro: 'Ranked by bite force in newtons, from a published measurement or a published estimate from skull mechanics. Methods and teeth differ between studies, so close values are about even. Animals without a published figure are left out.',
      value: (a) => Number(a.bite_force_n) || 0, show: (a) => fmtBite(a.bite_force_n)?.metric },
    { slug: 'longest', key: 'length_cm', label: 'Longest animals', stat: 'Length', cls: 'stat-sta', measurement: true,
      question: 'What is the longest animal in the world?', by: 'by length',
      intro: 'Ranked by length. Leg spans and wingspans are marked.',
      value: (a) => Number(a.length_cm) || 0, show: (a) => fmtLength(a.length_cm)?.metric }
];

// A measurement board needs at least three measured animals to be worth a
// page. Bite forces come from data/animal-measures.json (newtons, sourced).
export const CATEGORIES = Object.freeze(ALL_CATEGORIES.filter((category) => leaderboard(category).length >= 3));

// Where an animal sits on every ranking it is part of: [{ category, position, of }].
let boards = null;
export function ranksOf(animal) {
    boards ||= CATEGORIES.map((category) => {
        const board = leaderboard(category);
        return { category, of: board.length, at: new Map(board.map((entry, index) => [entry.slug, index + 1])) };
    });
    return boards.filter((board) => board.at.has(animal.slug)).map((board) => ({ category: board.category, position: board.at.get(animal.slug), of: board.of }));
}

export function leaderboard(category) {
    return animals
        .filter((animal) => category.value(animal) > 0 && (!category.measurement || !(animal.profile.unverifiedFacts || []).includes(category.key)))
        .sort((a, b) => category.value(b) - category.value(a) || a.rank - b.rank);
}
