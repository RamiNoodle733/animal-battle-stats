// The Human fighter for the Versus screen: an average adult man, unarmed and
// untrained. Humans are not listed as animals (no rank, no tier list, no
// animal pages); they only step into the ring. Same fields as
// /data/animals-lite.json, rated on the same 0-100 scale:
//   attack 36: punches, kicks and chokes, no claws, fangs or horns
//   defense 30: 80 kg of body, but bare skin
//   agility 50: slow over short distances, but upright, balanced and quick-handed
//   stamina 85: among the best endurance runners of all (persistence hunting)
//   intelligence 100: the top of the scale by definition
//   special 36: grappling, throwing and problem solving
// gr 31: at home on land, a poor fighter in deep water. tm 1: people fight as a
// team. cw 0.55, cm 20: a group of unarmed people gets 0.55 of the numbers credit a
// pack gets, losing at most 20 points (all four must match "Human" in
// data/battle-traits.json; a test checks it).
export const HUMAN = Object.freeze({
    n: 'Human',
    s: 'human',
    h: 1,
    sci: 'Homo sapiens',
    t: 'Human',
    c: 'Human',
    cls: 'Human',
    b: 'arena',
    tier: 'H',
    p: 41.3,
    r: null,
    i: '/images/human/human.svg',
    m: '/images/human/human.svg',
    ar: 0.417,
    k: 0.82,
    atk: 36,
    def: 30,
    agi: 50,
    sta: 85,
    int: 100,
    spl: 36,
    gr: 31,
    tm: 1,
    cw: 0.55,
    cm: 20,
    w: 80,
    v: 7.5,
    len: null,
    ht: 175,
    // Mean maximal molar bite of 15 healthy young men, 847 N (Waltimo & Könönen 1993,
    // Scand J Dent Res 101:171-175, https://pubmed.ncbi.nlm.nih.gov/8322012/).
    bf: 847,
    ls: 73,
    ab: ['Haymaker punch', 'Tackle and grapple'],
    res: 0
});
