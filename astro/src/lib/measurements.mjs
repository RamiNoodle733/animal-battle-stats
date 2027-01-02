const nf = (value, digits = 0) => Number(value).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export function fmtWeight(kg, inMatchup = false, showTiny = false) {
    const value = Number(kg);
    if (!(value > 0)) return null;
    const lb = value * 2.20462;
    const oz = value * 35.274;
    const pounds = `${nf(lb)} lb`;
    // insects weigh milligrams: "0 g" would read as nothing
    if (value < 0.001) {
        const milligrams = `${nf(value * 1e6, value < 0.00001 ? 1 : 0)} mg`;
        // Nobody can compare 0.000088 lb with 0.0000044 lb, so a matchup keeps milligrams.
        return { metric: milligrams, imperial: inMatchup ? milligrams : `${nf(oz, Math.min(8, 1 - Math.floor(Math.log10(oz))))} oz` };
    }
    if (value < 1) {
        const ounces = `${nf(oz, (showTiny && oz < 0.05) || (inMatchup && oz < 1) ? 2 : 1)} oz`;
        return { metric: `${nf(value * 1000, value < 0.01 ? 1 : 0)} g`, imperial: inMatchup && lb >= 1 ? pounds : ounces };
    }
    // Side by side, 13,000 lb against 485 lb says more than tons against pounds.
    if (value >= 1000) return { metric: `${nf(value / 1000, 1)} t`, imperial: inMatchup ? pounds : `${nf(lb / 2000, 1)} US tons` };
    return { metric: `${nf(value, value < 100 ? 1 : 0)} kg`, imperial: pounds };
}

// Keep big and small animals comparable in a ranking, including its prose.
export function fmtRankingWeight(kg) {
    const pair = fmtWeight(kg, kg >= 1000, true);
    if (kg >= 1000) pair.metric = `${nf(kg)} kg`;
    return pair;
}

export function fmtLength(cm) {
    const value = Number(cm);
    if (!(value > 0)) return null;
    if (value >= 100) return { metric: `${nf(value / 100, 2)} m`, imperial: `${nf(value / 30.48, 1)} ft` };
    return { metric: `${nf(value, 1)} cm`, imperial: `${nf(value / 2.54, 1)} in` };
}

// Preserve sub-unit speeds and exact tenths below 10 (for example 2 m/s = 7.2 km/h).
export function speedKmh(mps, digits = 0) {
    const kmh = Number(mps) * 3.6;
    const precise = kmh < 1 || (kmh < 10 && Number.isInteger(kmh * 10));
    return Number(kmh.toFixed(precise ? 1 : digits));
}

export function fmtSpeed(mps, digits = 0) {
    const value = Number(mps);
    if (!(value > 0)) return null;
    const kmh = speedKmh(value, digits);
    const mph = value * 2.23694;
    const places = mph < 1 || !Number.isInteger(kmh) ? 1 : digits;
    return { metric: `${kmh} km/h`, imperial: `${nf(mph, places)} mph` };
}

// Only exceptional measurements carry a qualifier into the compact picker.
export function qualified(pair, label) {
    if (!label || !pair) return pair;
    const note = ({ 'Dive speed': ' in a dive', 'Walking speed': ' walking', 'Bite (model)': ' (model)' })[label] || ' ' + label.toLowerCase();
    return { metric: pair.metric + note, imperial: pair.imperial + note };
}

export function fmtYears(years) {
    const value = Number(years);
    if (!(value > 0)) return null;
    return { metric: `${nf(value, 1)} years`, imperial: null };
}

// Bite force is a force: newtons, with pounds of force beside it, written "lb" because nobody outside a lab says "lbf".
// Many "PSI" figures online are pounds of force under the wrong unit, so the site does not show PSI.
export function fmtBite(newtons) {
    const value = Number(newtons);
    if (!(value > 0)) return null;
    const digits = value < 10 ? 1 : 0;
    return { metric: `${nf(value, digits)} N`, imperial: `${nf(value / 4.44822, digits)} lb` };
}
