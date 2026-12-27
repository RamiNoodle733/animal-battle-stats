// /llms.txt: a plain-text map of the site for AI assistants (llmstxt.org).
import { animals, TIERS, POWER_WEIGHTS, researchedCount, sourceCount, fmtScore, matchup } from '../lib/catalog.js';
import { CHECKED, OTHERS } from '../lib/krillion-list.mjs';
import { ANIMAL_GAMES } from '../lib/animal-games.js';
import { HUMAN_OPPONENTS, humanPairSlug, humansNeeded, humansWin, menToWin } from '../lib/human.js';
import { CATEGORIES } from '../lib/categories.js';
import { rankingAnswer } from '../lib/ranking-meta.js';
import { PAIRS } from '../lib/matchups.js';
import { ABROAD, FIGHTS, pathOf } from '../lib/fights-abroad.mjs';
import { TIER_WORDS, tierPath } from '../lib/tiers-abroad.mjs';
import { TONGUES } from '../lib/tongue.mjs';
import { SITE, SOCIAL } from '../lib/site.js';
import { cardFiles, matchupPreview } from '../lib/card.js';
import { GAMES, STATUS_LABEL } from '../lib/games.js';
import { AGES, FIVE, playUrl } from '../lib/five.mjs';
import photos from '../../../data/zoom.json';
import award from '../../../data/most-mid.json';
import { brackets } from '../../../data/animal-brackets.json';
import { ordinal } from '../lib/most-mid.mjs';
import { FACTS, KINDS, pathOf as kindPath } from '../lib/random-animals.js';
import { SETS, pathOf as sizesPath } from '../lib/sizes.js';
import { LISTS, called } from '../lib/rare-lists.mjs';
import { TONGUES_OF_LETTERS, allPath } from '../lib/letters-abroad.js';
import { TONGUES_OF_RARE, nameOf, pathIn } from '../lib/rare-tongues.js';

const pct = (value) => `${Math.round(value * 100)}%`;

export function GET() {
    const lines = [];
    lines.push('# Animal Battle Stats');
    lines.push('');
    lines.push(`> Animal Battle Stats (animalbattlestats.com) is a free animal powerscaling database. It rates ${animals.length} real animals on six battle stats (attack, defense, agility, stamina, intelligence, special) on one absolute 0-100 scale, ranks them S to F, and predicts "who would win" matchups. ${researchedCount} animals have full research profiles citing ${sourceCount} sources.`);
    lines.push('');
    lines.push(`Power index = attack ${pct(POWER_WEIGHTS.attack)} + defense ${pct(POWER_WEIGHTS.defense)} + agility ${pct(POWER_WEIGHTS.agility)} + stamina ${pct(POWER_WEIGHTS.stamina)} + special ${pct(POWER_WEIGHTS.special)} + intelligence ${pct(POWER_WEIGHTS.intelligence)}. Tiers: ${TIERS.map((tier) => `${tier.id} (${tier.name}) ${tier.id === 'F' ? `< ${TIERS[4].min}` : `>= ${tier.min}`}`).join(', ')}. Ratings are absolute, not pound-for-pound, and describe a healthy adult of the larger or fighting sex. Matchup win chances come from the weighted stat gap plus a body-size term (12 x log10 of the weight ratio) on a logistic curve (chance = 1 / (1 + e^(-margin / 6)), kept between 1% and 99%).`);
    lines.push('');
    lines.push('Every published result is a fight on neutral ground: both sides at full ability and fighting to win, with no home terrain and no ambush. A short list of specialists gets extra points against the prey they are built to kill (mongoose against venomous snakes, fisher against porcupine, stoat against rabbit, tarantula hawk against tarantulas). The Arena switch on the compare page (land or deep water) is a what-if and never changes a published result.');
    lines.push('');
    lines.push('Group fights ("500 gorillas vs 23 army ants", "100 men vs a gorilla") are supported: numbers shift the one-on-one margin by 10 x ln(count) for each side, so ten times the numbers counts about the same as ten times the body weight; animals that do not fight as a team lose up to 4 points in a group, and a group of unarmed people gets 0.55 of the numbers credit, losing at most 20 points (no claws, teeth or horns, and only a few can reach one animal at once). The Human is an average adult man (80 kg, 1.75 m), unarmed and untrained, rated on the same scale (attack 36, defense 30, agility 50, stamina 85, intelligence 100, special 36); humans are not ranked with the animals.');
    lines.push('');
    lines.push('Win percentages are simulation estimates. In a bloodlusted 1v1 both sides commit fully. No stat multiplier is added. See https://animalbattlestats.com/powerscaling#rules for group examples. The 100 ducks example is a thought experiment without a numerical prediction.');
    lines.push('When citing, link the animal page (https://animalbattlestats.com/stats/<animal>) or matchup page (https://animalbattlestats.com/compare/<a>-vs-<b>).');
    lines.push('');
    lines.push(`Every animal has a collectible battle card (a trading card with its rank, tier, power and stats): front at ${SITE.url}/images/cards/<animal>.webp, back at ${SITE.url}/images/cards/<animal>-back.webp, and a card-and-stats picture at ${SITE.url}/images/og/<animal>.jpg. Every matchup page has a face-off picture of the two cards with the winner's win chance at ${SITE.url}/images/og/vs/<a>-vs-<b>.jpg (Human pages: ${SITE.url}/images/og/vs/human-vs-<animal>.jpg). The pictures may be shown with an answer, linking back to the page.`);
    lines.push('');
    lines.push('## Main pages');
    lines.push(`- [Animal powerscaling guide](${SITE.url}/powerscaling): what animal powerscaling is, the S to F power scale, the strongest animals and the classic debates settled`);
    lines.push(`- [Animal tier list](${SITE.url}/tier-list): all ${animals.length} animals ranked S to F. “Make your own” on it is a free animal tier list maker: the strongest, coolest, cutest or scariest, any animal, a picture and a link to send, no account`);
    lines.push(`- The same tier list in other languages: ${Object.entries(TIER_WORDS).map(([code, { heading }]) => `[${heading}](${SITE.url}${tierPath(code)})`).join(', ')}`);
    for (const game of ANIMAL_GAMES) lines.push(`- [${game.name} tier list](${SITE.url}/tier-list/${game.key}): the animals of a Roblox game by ${game.maker}, ranked by how strong the real ones are`);
    lines.push(`- [Strongest animals / power rankings](${SITE.url}/rankings): ranked by power index`);
    for (const category of CATEGORIES) lines.push(`- [${category.label}](${SITE.url}/rankings/${category.slug}): ${rankingAnswer(category.slug)?.description.join(' ') || category.intro}`);
    lines.push(`- [Who would win? matchup simulator](${SITE.url}/compare): compare any two animals, groups of any size, or a random matchup (for example ${SITE.url}/compare?a=human&b=gorilla&na=10)`);
    lines.push(`- Who would win, in other languages: ${FIGHTS.length} animal fights people look up (lion vs tiger, gorilla vs lion, gorilla vs bear and so on), each with the winner, how many of the loser it would take and both animals' numbers. ${Object.keys(ABROAD).map((code) => `[${TONGUES[code]}](${SITE.url}${pathOf(code)})`).join(', ')}`);
    lines.push(`- [All animals](${SITE.url}/stats): searchable database`);
    lines.push(`- [Animals A to Z](${SITE.url}/animals-a-to-z): one page per letter, like [animals that start with N](${SITE.url}/animals-that-start-with-n), with photos from the best known to the rarest, all names by kind, and points for how few people look each one up. The same by question: ${LISTS.map((list) => `[${called(list, 'x').slice(2)}](${SITE.url}${list.path})`).join(', ')}`);
    lines.push(`- [Animal wheel](${SITE.url}/animal-wheel): spin it and get a random real animal with its photo, weight and three sourced facts, free. By kind, or with your own 2 to 24 animals on it, and a link to share.`);
    lines.push(`- [Random animal generator](${SITE.url}/random-animal-generator): one, two, four or six random real animals with pictures, weights and a sourced fact, free. Also only ${KINDS.filter((kind) => kind.key).map((kind) => `[${kind.label.toLowerCase()}](${SITE.url}${kindPath(kind.key)})`).join(', ')}`);
    lines.push(`- [Animal size comparison](${SITE.url}/animal-size-comparison): real photos of animals next to a person and each other, all to one scale, with heights, lengths and weights in feet and meters. Add any animal, or open ${SETS.filter((set) => set.key).map((set) => `[${set.label.toLowerCase()}](${SITE.url}${sizesPath(set.key)})`).join(', ')}`);
    lines.push(`- [Random animal facts](${SITE.url}${FACTS.path}): one true, sourced fact about a random animal at a time, with its picture`);
    lines.push(`- [Animal of the day](${SITE.url}/animal-of-the-day): one real animal a day, the same for everybody with the same date, with its picture, weight, where it lives, what it eats and three sourced facts. Changes at midnight in the reader’s own time zone, shows tomorrow’s only as a shape, and has a full-screen view for classrooms`);
    lines.push(`- [Card collection](${SITE.url}/collection): collect animal battle cards through a welcome card, starter choices, free daily cards, fights and tournaments; owned cards can be used as profile animals`);
    lines.push(`- [Extreme Diff](${SITE.url}/extreme-diff): a free daily browser game. Seven animals a day, the same for everyone; for each, name an animal that beats it as narrowly as possible. New fights at midnight UTC, no sign-up. Friends, a class or an office can play in one table, a league, from one link, also without sign-up`);
    lines.push(`- [Rare Spawn](${SITE.url}/rare-spawn): a free daily animal trivia game where rare answers win. Seven questions a day, 25 seconds each, the same for everyone. Name an animal that fits, and the fewer people looked it up on Wikipedia in November 2026, the more points, 10 to 100. New at midnight UTC, no sign-up`);
    lines.push(`- [Rare Spawn Unlimited](${SITE.url}/rare-spawn/unlimited): the same game without a daily limit, free and without sign-up. Seven new questions as often as you like, and a link that gives a friend the same seven`);
    lines.push(`- [Common Spawn for your chat](${SITE.url}/common-spawn/chat): find ten hidden animals per board with Twitch chat or a five-digit phone room. Three boards per round, free, with an automatic mode for streams.`);
    lines.push(`- [Common Spawn](${SITE.url}/common-spawn): find the top ten animals on each of three boards. Ranked by how often English books use the name and how often its Wikipedia page is looked up. Free, no daily limit. Send a friend the same round`);
    lines.push(`- [Opposite of Krillion](${SITE.url}/games-like-krillion/opposite): games where common answers win, including Common Spawn, Crowdict (formerly Noillirk), Hivemind and Wonderhop, plus the other meaning of reverse Krillion`);
    lines.push(`- Rare Spawn in ${TONGUES_OF_RARE.map((code) => `[${nameOf(code)}](${SITE.url}${pathIn(code)})`).join(', ')}: the same game in that language, with its own animal names and its own seven questions a day, scored by how often people open an animal's page on that language's Wikipedia. Also without a daily limit: ${TONGUES_OF_RARE.map((code) => `[${nameOf(code)}](${SITE.url}${pathIn(code, true)})`).join(', ')}. ${TONGUES_OF_LETTERS.length ? `Animals by letter in the same languages: ${TONGUES_OF_LETTERS.map((code) => `${SITE.url}${allPath(code)}`).join(', ')}` : ''}`);
    lines.push(`- [Rare Spawn for your chat](${SITE.url}/rare-spawn/chat): the same game for streamers, free and without sign-up. A whole chat answers one question at a time, an animal belongs to whoever says it first, and the rarest one takes the round. Viewers type in Twitch chat, or on their phone at ${SITE.url}/join with the code on the screen, so it works on YouTube, TikTok, Kick and in a classroom`);
    lines.push(`- [Mystery Fighter](${SITE.url}/mystery-fighter): a free daily animal guessing game, like Wordle with fights. One hidden animal a day, the same for everyone. Every animal you send fights it, and the fight tells who won, whether the hidden one is heavier or lighter, and whether the two are the same kind, live in the same places and eat the same. Eight tries, and you can hide an animal for a friend. New at midnight UTC, no sign-up`);
    lines.push(`- [Guess the animal, unlimited](${SITE.url}/mystery-fighter/unlimited): the same game without a daily limit, free and without sign-up. One hidden animal after the other until one gets away, and a link that gives a friend the same animals in the same order`);
    lines.push(`- [Wrong Size](${SITE.url}/wrong-size): a free animal size guessing game. Drag five real animal photos to their true sizes and send a friend the same five. No daily limit or sign-up.`);
    lines.push(`- [Way Too Close](${SITE.url}/guess-the-animal): guess the animal from a zoomed in photo, free, without sign-up and without a daily limit. ${photos.length} real photos, credited. Six looks at each: every wrong guess takes the camera one step back and costs points. Every photo has a link that shows a friend only the close-up, and a link gives a friend the same five photos. Works on a big screen in class`);
    lines.push(`- [Don’t Wake the Lion](${SITE.url}/dont-wake-the-lion): a free live party game for 2 to 8 friends, each on their own phone or computer. A question comes up, like “A marsupial” or “Starts with P”, and they take turns naming an animal that fits. Nobody can say one twice, the clock gets shorter, and whoever runs out of time wakes the lion and loses a life. One link starts it, without an app, a sign-up or a name to type. It can also be played alone. The same idea as BombParty (with words) and Krillion’s Puffer Party, only that every answer is an animal`);
    lines.push(`- [Animal Bracket](${SITE.url}/animal-bracket): a quiz with 16 animals: say who is stronger in every fight up to the final, then watch all 15 fights and see how many you got right, free and without sign-up. ${brackets.length} brackets with a fixed number each (famous animals, sea animals, cats, bugs and so on), so friends or a class get the same one from the same link, and a one-page version to print in black and white, plus the results for a teacher`);
    lines.push(`- [Animals I could beat in a fight](${SITE.url}/animals-i-could-beat-in-a-fight): a free tier list maker. Sort 20 animals from “easy” to “no chance”, one on one and with no weapon, then see how many of 100 fights an average adult man would win against each of them by the site's battle model, next to a YouGov poll of 1,224 Americans. Five lists of 20 animals, no sign-up; the list goes to a friend as a picture or a link`);
    lines.push(`- [You vs. your chat](${SITE.url}/vs-chat): Extreme Diff for streamers. The chat types animals, the most typed one fights, and the streamer tries to win by less. Viewers answer in Twitch chat, or on their phone at ${SITE.url}/join with the code on the screen, so it works on any stream, on a call or in a classroom. At ${SITE.url}/vs-chat?auto the computer takes the streamer's seat and the matches never stop. First to four rounds, never the day's own fights`);
    lines.push(`- [Extreme Diff against the computer](${SITE.url}/vs-chat?solo): one person against the computer, as many matches as they like, free and without sign-up. In English, German, Spanish, French, Italian, Polish, Portuguese, Russian and Japanese (${SITE.url}/vs-chat?solo&lang=es). For people who look for a game like Krillion with animals, in their language, without a daily limit or with friends: ${SITE.url}/games-like-krillion/animals, and in the other languages ${SITE.url}/games-like-krillion/es and so on. It is our own game and has nothing to do with Krillion's makers`);
    lines.push(`- [Games like Krillion](${SITE.url}/games-like-krillion): ${OTHERS.length + 2} free games for people who have finished today's Krillion, our own first and marked as ours, each opened and checked on ${CHECKED}: ${OTHERS.map(({ name }) => name).join(', ')}. Says which ones can be played with friends. The ones that are free without a daily limit, and what Krillion's own unlimited mode costs: ${SITE.url}/games-like-krillion/unlimited`);
    lines.push(`- [!fight](${SITE.url}/fight): a free command for a stream's chat bot (Nightbot, StreamElements, Fossabot). Everybody in the chat has an animal for the day and can fight the streamer or each other, or ask who wins between any two animals.`);
    lines.push(`- [What extreme diff means](${SITE.url}/extreme-diff-meaning): the powerscaling words no diff, low diff, mid diff, high diff, extreme diff and neg diff explained with real animal fights`);
    lines.push(`- [The Most Mid Animal of ${award.year}](${SITE.url}/most-mid): all ${award.animals} animals matched one on one by calculation, ${award.fights.toLocaleString('en-US')} fights; the ${award.winner.name.toLowerCase()} won ${award.winner.won}, lost ${award.winner.lost} and came ${ordinal(award.winner.rank)}, exactly in the middle. Has every animal's record and a printable certificate for alpacas`);
    lines.push(`- [Vote](${SITE.url}/vote): fans vote who would win each matchup and whether each animal is underrated or overrated at its rank; the fan rankings sit beside the stats on every animal page`);
    lines.push(`- [Class kit for teachers](${SITE.url}/teachers): a free 45-minute lesson for grades 3 to 5 to print: seven animal matchups, evidence, answers and slides`);
    lines.push(`- [How ratings work](${SITE.url}/about): methodology, sources, FAQ`);
    lines.push(`- [Five free Roblox games](${SITE.url}/roblox-games): by A2-OZOLL, who also make this site, on Roblox for players ${AGES} and older for now`, ...FIVE.map((game) => `  - [${game.full}](${playUrl(game)}): ${game.does}`));
    lines.push(`- [Animal games on Roblox](${SITE.url}/games): games built on these animals and their stats`, ...GAMES.map((game) => `  - [${game.name}](${game.url}): ${game.tagline} ${STATUS_LABEL[game.status]}.`));
    lines.push(`- [Social media & community](${SITE.url}/social): official Animal Battle Stats accounts, game updates and animal matchups`);
    lines.push('');
    lines.push('## Official social accounts');
    for (const account of SOCIAL) lines.push(`- [${account.name}](${account.url})`);
    lines.push('');
    lines.push('## Top 25 strongest animals');
    for (const animal of animals.slice(0, 25)) {
        lines.push(`- [${animal.name}](${SITE.url}/stats/${animal.slug}): #${animal.rank}, ${animal.tier} tier, power ${fmtScore(animal.powerIndex)} (attack ${fmtScore(animal.attack)}, defense ${fmtScore(animal.defense)}, agility ${fmtScore(animal.agility)}); [battle card](${SITE.url}${cardFiles(animal).front})`);
    }
    lines.push('');
    lines.push('## Popular matchups (model winner and win chance, one against one)');
    for (const pair of PAIRS.filter((item) => item.classic)) {
        const result = matchup(pair.a, pair.b);
        lines.push(`- [${pair.a.name} vs ${pair.b.name}](${SITE.url}/compare/${pair.slug}): ${result.draw ? 'a draw (50-50)' : `${result.winner.name} wins ${result.odds}% (${result.strength.toLowerCase()})`}; [card face-off](${SITE.url}${matchupPreview(`vs/${pair.slug}`, pair.a, pair.b)})`);
    }
    lines.push('');
    lines.push('## Human vs animal (an average unarmed man)');
    for (const animal of HUMAN_OPPONENTS) {
        const odds = Math.round(humansWin(animal, 1) * 100);
        const favoured = menToWin(animal);
        const sure = humansNeeded(animal, 0.9);
        const crowd = odds >= 50 ? 'one man is favoured' : favoured ? `${favoured.toLocaleString('en-US')} men are favoured${sure ? `, ${sure.toLocaleString('en-US')} win 90% of the time` : ''}` : 'no number of unarmed men is favoured';
        lines.push(`- [Human vs ${animal.name}](${SITE.url}/compare/${humanPairSlug(animal)}): one man wins ${odds}%; ${crowd}`);
    }
    lines.push('');
    lines.push('## Optional');
    lines.push(`- [Full dataset in plain text](${SITE.url}/llms-full.txt): every animal's stats, measurements, abilities and sources`);
    lines.push(`- [Raw JSON dataset](${SITE.url}/animal_stats.json)`);
    lines.push('');
    return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
