// Guests on small game pages ask our server nothing (astro/src/scripts/quiet-guest.js). docs/tally.md

// Our own server, where a request costs nothing of Cloudflare's 100,000 a day. It can't see this site's cookie there.
export const SERVER = 'https://animal-battle-stats.onrender.com';

// On these pages one player in so many is counted, for all of them, with an account or without. 1 or no line: everybody is. Never more than a hundred.
export const SPEAKS_FOR = { '/ja/rare-spawn': 20, '/ja/rare-spawn/unlimited': 20, '/ja/wrong-size': 10, '/ja/guess-the-animal': 10, '/ja/could-you-beat-it': 10, '/ja/how-many-men': 10, '/ja/extreme-diff': 10, '/ja': 10, '/ar/could-you-beat-it': 10, '/ar/rare-spawn': 20, '/ar/rare-spawn/unlimited': 20 };

// What GET /api/auth?action=providers says.
export const WAYS = { google: true, roblox: true, github: true, email: true };

// A name to start with, which somebody in Japan can read: "NemuiKapibara27" is a sleepy capybara. Every mix of them passes the server's own
// rules for names (test/quiet-guest.test.js), and there are so many that a busy evening doesn't use them up.
export const STYLES = ['Nemui', 'Hayai', 'Tsuyoi', 'Chiisai', 'Ookii', 'Harapeko', 'Nazono', 'Hashiru', 'Maigono', 'Nonkina', 'Genkina', 'Yoakeno', 'Nora',
    'Kakure', 'Hirune', 'Tabisuru', 'Hatsumimi'];
export const WORDS = ['Kapibara', 'Tanuki', 'Okapi', 'Kawauso', 'Arumajiro', 'Namakemono', 'Mendako', 'Risu', 'Pengin', 'Raion', 'Tora', 'Panda', 'Koara',
    'Fukurou', 'Suzume', 'Harinezumi', 'Kabutomushi', 'Kuwagata', 'Dangomushi', 'Iruka', 'Kujira', 'Azarashi', 'Rakko', 'Kurage', 'Ahiru', 'Yagi', 'Hitsuji',
    'Shika', 'Neko', 'Usagi', 'Kuma', 'Shachi', 'Hyou', 'Ookami', 'Mogura', 'Kamonohashi', 'Hashibirokou', 'Kaba', 'Gorira', 'Kangaruu', 'Araiguma',
    'Yamaarashi', 'Momonga', 'Okojo', 'Raichou', 'Tsubame', 'Kamome', 'Perikan', 'Furamingo', 'Kame', 'Iguana', 'Tokage', 'Kaeru', 'Imori', 'Manbou',
    'Chinanago', 'Uparupa'];
export const NUMBERS = [10, 11, 12, 15, 17, 20, 21, 22, 23, 25, 27, 30, 31, 32, 33, 35, 37, 50, 51, 52, 53, 55, 57, 70, 71, 72, 73, 75, 77, 80, 81, 82, 83, 85, 87];
