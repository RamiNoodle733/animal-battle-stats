// Scoring snapshot from the clips. No account writes or in-game rewards.
// Each roster row has Seal win %, points, rarity points, Capybara win %, and reptile eligibility.
import { marks, ratings } from "./answers.json";
export function score(k, view, input) {
    if (k === "squid" || k === "tuna") {
        const squid = k === "squid", right = input.i === 1;
        return [
            right,
            right ? squid ? "You stayed" : "You called" : squid ? "Your floor" : "The geese",
            right ? squid ? "up!" : "it!" : squid ? "dropped!" : "lost!",
            squid ? "Colossal Squid wins 64% of the time. In the game it weighs 470 kg, compared with 150 kg for Giant Squid." : "One tuna beats all six geese in 64% of the game’s matchups.",
            squid ? "In the clip, five picks went to Giant and three to Colossal, including bots. The blue floor dropped." : "The clip picked Tuna. Even six geese were the underdogs.",
            view[6 + input.i],
            squid ? "Colossal Squid wins · 64%" : "One tuna wins · 64%",
            view[5]
        ];
    }
    if (k === "seal" || k === "capybara") {
        const { id, name } = input, [pct, pts2, rare, g, reptile] = ratings[id], cap = k === "capybara", good = cap ? rare > 0 : pts2 > 0, best = !cap && good && pct === 51;
        const facts = cap ? !reptile ? name + " isn’t a reptile." : name + " wins " + g + "% against Capybara. " + (good ? "This earns " + rare + " base points for rarity." : "That misses the win threshold.") : name + " wins " + pct + "% against Seal. " + (good ? "That earns " + pts2 + " base points." : "This round needs a win.");
        const record = cap ? "In the clip both reptiles won. Alligator earned 10. King Cobra earned 80 plus a 75-point streak bonus." : "62 animals beat the seal. The clip’s hyena won 51% and earned 150 plus a 75-point streak bonus.";
        return [good, good ? cap ? rare >= 80 ? "Rare" : "Valid" : best ? "Photo" : "A clean" : "Try", good ? cap ? "pick!" : best ? "finish!" : "win!" : "again!", facts, record, name, cap ? good ? rare + " base points" : "No points" : pct + "% against Seal", id];
    }
    const { guess, idx, isCount, picked } = input, cm = k === "camel", oct = k === "octopus", cats = k === "python";
    const answer = { camel: 300, octopus: 9, gators: isCount ? 6 : 1200, python: isCount ? 10 : 50 }[k];
    const pts = isCount ? null : marks[k][idx];
    const exact = guess === answer, perfect = exact || pts === 101, high = guess > answer;
    const fact = oct ? "Nine octopuses are the first group to beat a bison more than half the time." : cm ? "A Bactrian camel measures 3 m. A red fox measures 1.05 m." : cats ? "The reticulated python weighs 50 kg, about ten 5 kg house cats." : "A giraffe weighs 1,200 kg, about six 200 kg alligators.";
    const line = oct ? "The clip locked in nine for 300 points in the double final." : cm ? "The clip stopped at 2.9 m and earned Perfect. That’s just 10 cm short." : cats ? "The clip guessed 57 kg. The scale revealed 50 kg." : "The clip asked three or six. Six alligators balance the scale.";
    const shown = cm ? "3 m" : oct ? "9 octopuses" : isCount ? cats ? "10 cats" : "6 gators" : cats ? "50 kg" : "1,200 kg";
    return [perfect, perfect ? exact ? "Exactly" : "Close enough." : "Too", perfect ? exact ? "right!" : "Perfect!" : high ? "high!" : "low!", "You guessed " + picked + ". " + fact, line, picked, "Answer · " + shown, view[4], isCount ? "" : Math.min(pts, 100) + " / 100 accuracy points"];
}
