import fights from '../../../data/fights-on-google.json' with { type: 'json' };

// The animal lists and the letter pages, in every language, are for people who play and follow a link.
// Google leaves them out, all other search engines find them as before. They stay open and have a sitemap of
// their own (sitemap-lists.xml, also named in robots.txt), so Google reads the change soon. true puts them back.
export const LISTS_ON_GOOGLE = false;

// The same for the fight pages, in every language: only those stay that somebody has opened from a Google search
// (their addresses are in data/fights-on-google.json, read in Search Console). true puts all of them back.
export const FIGHTS_ON_GOOGLE = false;
const kept = new Set(fights.kept);
export const fightOnGoogle = (path) => FIGHTS_ON_GOOGLE || kept.has(path);

// The page of an animal a Roblox game got after December 30, 2026: for people who follow a link and for the other
// search engines. Google finds the game’s list, where the same animal stands with its numbers and its fights.
export const NEW_ANIMALS = ['/tier-list/feral-animal-survival/giraffe'];
export const animalOnGoogle = (path) => !NEW_ANIMALS.includes(path);
