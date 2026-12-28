// Only explicit measurement pairs. Keep the original text order for each surface.
const escape = text => String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function unitPair(value, mode = '', label = '') {
    if (!value) return '—';
    if (!value.imperial || value.metric === value.imperial) return escape(value.metric);
    const { metric, imperial } = value;
    const [first, second] = mode === 'us-first' ? [imperial, metric] : [metric, imperial];
    const length = Math.max(first.length, second.length);
    const width = mode || length <= 7 ? '' : length <= 9 ? ' units-wide' : ' units-long';
    const parts = mode === 'paren' || mode === 'us-first'
        ? '<span>' + (label ? escape(label) + ' ' : '') + '(</span><span>' + escape(second) + '</span><span>)</span>'
        : (mode === 'slash' ? '<span>/</span> ' : '') + '<span>' + escape(second) + '</span>';
    return '<span class="units' + (mode ? ' units-' + mode : width) + '"><span>' + escape(first) + '</span> ' + parts + '</span>';
}

// The random pick and the daily animal both carry [metric, imperial, comparison].
export function weightPair([metric, imperial]) {
    return metric ? unitPair({ metric, imperial }, 'paren') : '';
}
