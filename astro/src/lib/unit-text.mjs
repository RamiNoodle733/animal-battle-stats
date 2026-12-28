// Only text goes into these fragments. Keep authored pairs (including their rounding)
// and the metric-first reading order when the layout puts US measurements first.
const escape = text => String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function unitPair(value, mode = '', label = '') {
    if (!value) return '—';
    const metric = escape(value.metric);
    if (!value.imperial || value.metric === value.imperial) return metric;
    const us = escape(value.imperial);
    const length = Math.max(metric.length, us.length);
    const width = mode || length <= 7 ? '' : length <= 9 ? ' units-wide' : ' units-long';
    const parts = mode === 'prose'
        ? '<span>' + (label ? escape(label) + ' ' : '') + '(</span><span>' + us + '</span><span>)</span>'
        : (mode === 'slash' ? '<span>/</span> ' : '') + '<span>' + us + '</span>';
    return '<span class="units' + (mode ? ' units-' + mode : width) + '"><span>' + metric + '</span> ' + parts + '</span>';
}

const conversions = {
    'km/h': [1 / 1.609344, 'mph'], 'm/s': [2.23694, 'mph'],
    kg: [2.20462, 'lb'], g: [1 / 28.3495, 'oz'], mg: [1 / 28349.5, 'oz'],
    t: [1.10231, 'US tons'], 'metric tons': [1.10231, 'US tons'],
    m: [1 / 0.3048, 'ft'], cm: [1 / 2.54, 'in'], mm: [1 / 25.4, 'in'], km: [1 / 1.609344, 'mi'],
    kilometers: [1 / 1.609344, 'mi'], meters: [1 / 0.3048, 'ft'],
    N: [1 / 4.44822, 'lb'], newtons: [1 / 4.44822, 'lb']
};
const number = String.raw`\d[\d,]*(?:\.\d+)?(?:(?: to | and |[–-])\d[\d,]*(?:\.\d+)?)?`;
const metric = Object.keys(conversions).join('|');
const us = String.raw`(?:about )?` + number + String.raw`\s*(?:mph|lb|oz|in|ft(?: \d+ in)?|US tons|mi)`;
// Take a pair as a whole, including the occasional US-first pair in a source note.
const measurement = new RegExp(String.raw`(?<![\w.,])(?:(${us}) \((${number}\s+(?:${metric}))\)|(${number})(\s+)(${metric})\b(?![/²³])(?: \((${us})\))?)`, 'g');

function convert(numbers, unit, dial = false) {
    const [factor, label] = conversions[unit];
    return numbers.replace(/[\d,.]+/g, raw => {
        const n = Number(raw.replaceAll(',', '')) * factor;
        // The quiz dial steps by a centimeter or a tenth of a kilogram at the low end.
        const digits = dial && unit === 'm' ? 2 : dial && unit === 'kg' && n < 22.1 ? 1 :
            n > 0 && n < 1 ? 1 - Math.floor(Math.log10(n)) : n < 10 || raw.includes('.') ? 1 : 0;
        return n.toLocaleString('en-US', { maximumFractionDigits: Math.min(10, digits) });
    }) + ' ' + label;
}

// Plain text for controls that can only show one unit, including range inputs.
export function usText(text) {
    return text.replace(measurement, (_match, first, _second, numbers, _gap, unit, paired) => first || paired || convert(numbers, unit, true));
}

export function unitText(text) {
    const clean = escape(text).replace(/\blb[sf]\b/g, 'lb');
    return clean.replace(measurement, (_match, first, second, numbers, gap, unit, paired) => {
        if (first) return unitPair({ metric: second, imperial: first }, 'prose');
        return unitPair({ metric: numbers + gap + unit, imperial: paired || convert(numbers, unit) }, paired ? 'prose' : 'single');
    });
}
