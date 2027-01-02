// Guests on the Japanese pages ask our server nothing (astro/src/scripts/quiet-guest.js). docs/tally.md

// On these pages one guest in so many is counted, for all of them. 1 or no line: everybody is. Never more than a hundred.
export const SPEAKS_FOR = { '/ja/rare-spawn': 10, '/ja/rare-spawn/unlimited': 10 };

// What GET /api/auth?action=providers says.
export const WAYS = { google: true, roblox: true, github: true, email: true };

// A suggested name is one of these words in one of these styles, as in lib/names.js.
export const WORDS = ['Capybara', 'RedFox', 'GrayWolf', 'PolarBear', 'Axolotl', 'Cheetah', 'Jaguar', 'Falcon', 'Orca', 'GreatWhite', 'Megalodon', 'Wolverine',
    'HoneyBadger', 'Pangolin', 'RedPanda', 'Okapi', 'Giraffe', 'Bison', 'Moose', 'Otter', 'Lynx', 'Puffin', 'Kiwi', 'Dingo', 'Gazelle', 'Ibex', 'Koala',
    'Narwhal', 'Ocelot', 'Osprey', 'Quokka', 'SeaOtter', 'Serval', 'SnowyOwl', 'SunBear', 'Toucan', 'Squid', 'Viper'];
export const STYLES = ['*Main', '*Fan', '*Enjoyer', '*Energy', '*OnTop', 'NoDiff*', 'LowDiff*', 'MidDiff*', 'HighDiff*', 'Solo*', 'Average*', 'Lowkey*',
    'Sleepy*', 'Hungry*', 'Speedy*', 'Tiny*', 'Captain*'];
