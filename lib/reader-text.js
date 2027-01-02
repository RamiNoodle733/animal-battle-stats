'use strict';

// The research reports were written for us as much as for readers: "ABS should reward this as a real trait", "Production copy should avoid
// ...", "This report does not invent a status". Those sentences are notes to whoever builds the site, and until December 25, 2026 about
// 200 animal pages showed them. This takes them out, sentence by sentence, and leaves everything about the animal as it is.

const NOTES = [
    // Work on the site and on the report itself.
    /\bproduction[- ](?:copy|pass|migration|page|site|field|entry|profile|data|text|use|art|image|asset|record|ABS|display|language|version|model|label|UI)/i,
    /\bmigration[- ]time\b|\bbefore migration\b/i,
    /\b(?:this|the|a|future|next|current) (?:research |evidence |source |accuracy )?(?:report|pass|dossier|review pass|write-?up|worksheet)\b(?! (?:from|by|of a|in the journal))/i,
    /\bresearch pass\b|\breviewed here\b|\b(?:used|located|found|cited|confirmed|reviewed|consulted) (?:here|in this (?:pass|report|review|research))\b/i,
    /\b(?:old|current|existing|legacy|previous|live) (?:site|website|roster entry|database|dataset|page)\b|\bplaceholder\b|\bsite[- ](?:ready|copy|facing)\b/i,
    /\bmust be (?:re)?checked\b|\bshould be (?:re)?(?:checked|verified|confirmed|resolved|refreshed|revisited)\b/i,
    /\b(?:in|during) this run\b|\bthis run (?:found|did|could|has|was|uses?)\b|\bresearch file\b|\bthe live catalogue|\boverhaul\b|\bproposed profile\b|\bspeed field\b|\bfilling every field\b|\bproduction taxonomy\b|\bunfilled\b|\bextra bodies\b|\bpack-combat\b|\bnone is invented\b|\bever implemented\b/i,
    /^(?:Do not|Avoid|Never|Use the|Treat|Keep)\b/,
    // Orders about the ratings.
    /\bcalibrat(?:e|ed|ion)\b|\bthe correct (?:profile|normali[sz]ation)\b|\bthis profile (?:is |therefore ){1,2}(?:intentionally|deliberately)\b/i,
    /\b(?:ABS|Animal Battle Stats|the (?:site|roster|profile|ratings?|entry|model|scores?|page|card|stat|stats|system|game|matchup engine|engine|simulator))\b[^.]*\b(?:should|must|needs?(?: to)?|ought|cannot|can't)\b/i,
    /\b(?:should|must)\b[^.]*\b(?:ABS|Animal Battle Stats|roster|ratings?|scores?|scored|scaling|specimen|stats?|statistics?|statline|representative|Attack|Defense|Agility|Stamina|Intelligence|Special|Raw Power)\b/,
    /\b(?:ABS|Animal Battle Stats)\b[^.]*\b(?:purposes|scaling|specimen|representative|canonical|interpretation|convention|profile|entry|use|test|rule|rules|approach|question|framework|identity|niche)\b/i,
    /\b(?:canonical|representative|correct|default) (?:ABS|battle|combat|roster)\b/i,
    /\bshould\b[^.]*\b(?:fictionali[sz]ed|overhaul|provenance|instant|preserved|handled cautiously|supply|mapping|rank as|permit|casually assigned|be added|sit (?:above|below|between)|somehow|mislabel+ed|emphasi[sz]e|dated|universali[sz]ed|calibrated|define|recorded|share a generic|power-scaled|reward|equate|canonical|copied|import|receive|compressed|future|based on|propagated|inherit|replace the|collapsed|inferred|respect their|not approach a|erase|stay in)\b|\b(?:any |a )?future (?:site|range|ABS|production|colony)\b/i,
    /\b(?:tests?|examples?|cases?|reminders?|illustrations?|animals?) (?:of|for|that|why|to)\b[^.]*\b(?:ABS|Animal Battle Stats|roster|scal(?:e|ing)|ratings?|inflat\w+)\b|\b(?:calibration|anti-inflation|stress) (?:test|animal|case|example)|\btests? of whether\b/i,
    /\bproduction (?:should|must|needs)\b|\bdouble-count|\binflat(?:e|ed|ing|ion)\b[^.]*\b(?:scores?|strength|Attack|Defense|Agility|Stamina|power|ratings?|totals?|numbers?|stats?)\b/,
    /\b(?:receives?|earns?|gets?|deserves?|grants?|merits?) (?:no |an? |its |the )?(?:ABS |extra |separate )?(?:score|bonus|bod(?:y|ies)|rating bonus)\b/i
];

// "Its horns should be treated as ...": an order in a text about fighting. In a text about its life the same words warn a reader ("the
// washing should not be interpreted as hygiene"), so there they stay.
const ORDERS = [
    /\b(?:should|must)(?: therefore| also| still| only| never| not| always| instead)* (?:be |not be )?(?:treated (?!as (?:harmless|powerful|wild))|scored|rated|model+ed|represented|interpreted|translated|presented|label+ed|described|depicted|separated?|distinguish(?:ed)?|avoid(?:ed)?|converted|inflated?|rewarded?|credited|penali[sz]ed|counted|assigned|given|read|used|assumed|imagined|pictured|kept (?!with)|remain)\b/i
];

// The same split the import uses: only where a capital follows, so "16.4 m" and "c. 30" stay in one piece.
const sentences = (text) => text.split(/(?<=[.!?]["”)]?)\s+(?=[A-Z0-9"“(†])/);
const isNote = (sentence, fighting = true) => NOTES.some((note) => note.test(sentence)) || (fighting && ORDERS.some((order) => order.test(sentence)));

// "Wing strikes can create space, but should not be scored as clubs." says something about the animal first: that half stays.
const TURN = /,?\s(?:but|so|yet|while|although)\s(?=[^.]{0,70}\b(?:should|must|cannot|report|site|production|ABS|canonical)\b)|,\s(?:if a separate|reversing|vastly larger than the|contrary to|matching this|making|illustrating|showing|confirming|demonstrating|which|because)\s|\sbecause\s|\sthat makes\s|\sand the correct\s|\sand should\s|\sand (?:are |is )?therefore\s|;\s/g;
function withoutNote(text, fighting = true) {
    // "(2018 assessment; the IUCN page itself was not readable in this run)"
    const sentence = text.replace(/\s*\([^()]*\)/g, (aside) => (isNote(aside, fighting) ? '' : aside));
    if (!isNote(sentence, fighting)) return sentence;
    const turns = [...sentence.matchAll(TURN)].map((turn) => sentence.slice(0, turn.index).trim()).reverse();
    // What other pages say or claim makes no sense without the half that answers it.
    const lead = turns.find((part) => !isNote(part, fighting) && !/\b(?:pages?|sources?|claims?|labels?|Commons|estimates?|categories|category|examples?|why)\b/i.test(part) && part.split(/\s+/).length >= 5 && !/^(?:[A-Z][a-z]+ing|Although|While|Because|If|When|As|Since|Despite|Though|For|On|In)\b/.test(part) && !/[:(“"]\s*[^)”"]*$/.test(part.replace(/\([^)]*\)/g, '')));
    return lead ? `${lead.replace(/[,;:]$/, '')}.` : '';
}

function forReaders(text, { fighting = true } = {}) {
    return String(text || '').split('\n')
        .map((line) => sentences(line).map((sentence) => withoutNote(sentence, fighting)).filter(Boolean).join(' ')
            // The reports counted 225 animals; the site has had more since October 2026.
            .replace(/\b225-animal /g, '')
            // The page calls the animal it rates "rated specimen".
            .replace(/ (?:already researched|canonically)\b/g, '').replace(/\bcanonical\b/g, 'rated').replace(/\bCanonical\b/g, 'Rated').replace(/\bABS\b/g, 'Animal Battle Stats'))
        .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { forReaders, isNote, withoutNote, sentences };
