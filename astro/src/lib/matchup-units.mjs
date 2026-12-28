import { qualified, fmtBite, fmtLength, fmtSpeed, fmtWeight } from './measurements.mjs';

const preference = 'abs.matchup.units';
const usZones = new Set([
    'Pacific/Honolulu', 'US/Hawaii', 'US/Alaska', 'US/Aleutian', 'US/Arizona', 'US/Central',
    'US/Eastern', 'US/East-Indiana', 'US/Indiana-Starke', 'US/Michigan', 'US/Mountain', 'US/Pacific',
    ...[
        'Adak', 'Anchorage', 'Boise', 'Chicago', 'Denver', 'Detroit', 'Juneau', 'Los_Angeles',
        'Menominee', 'Metlakatla', 'New_York', 'Nome', 'Phoenix', 'Sitka', 'Yakutat',
        'Indiana/Indianapolis', 'Indiana/Knox', 'Indiana/Marengo', 'Indiana/Petersburg',
        'Indiana/Tell_City', 'Indiana/Vevay', 'Indiana/Vincennes', 'Indiana/Winamac',
        'Kentucky/Louisville', 'Kentucky/Monticello', 'North_Dakota/Beulah', 'North_Dakota/Center',
        'North_Dakota/New_Salem', 'Indianapolis', 'Louisville', 'Knox_IN', 'Shiprock', 'Atka'
    ].map(zone => `America/${zone}`)
]);

export function preferredUnits(saved, language, zone) {
    if (saved === 'imperial' || saved === 'metric') return saved;
    let region;
    try { region = new Intl.Locale(language).region; } catch { /* No usable region. */ }
    return (region ? region === 'US' : usZones.has(zone)) ? 'imperial' : 'metric';
}

// Serialize the same zone list once at build time. Only check the clock for regionless locales.
export function unitsScript() {
    const group = prefix => [...usZones].filter(z => z.startsWith(prefix)).map(z => z.slice(prefix.length)).join('|');
    const zones = ('Pacific/Honolulu|US/(' + group('US/') + ')|America/(' + group('America/') + ')').replaceAll('/', '\\/');
    return `(()=>{let s,r;try{s=localStorage.getItem('${preference}')}catch{}try{r=new Intl.Locale(navigator.language).region}catch{}if(s==='imperial'||s!=='metric'&&(r?r==='US':/^(${zones})$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)))document.documentElement.classList.add('us-units')})()`;
}

// Full build-time records and compact picker records describe one animal, even in a crowd.
const rows = [
    ['weight', 'Weight', 'Weight', a => a.weight_kg ?? a.w, kg => fmtWeight(kg, true)],
    ['speed', 'Top speed', 'Speed', a => a.speed_mps ?? a.v, fmtSpeed],
    ['bite', 'Bite force', 'Bite', a => a.bite_force_n ?? a.bf, fmtBite],
    ['size', 'Size', 'Size', a => a.length_cm || a.height_cm || a.len || a.ht, fmtLength]
];

function pair(format, na, nb, units, qa, qb) {
    const text = (value, label) => qualified(format(value), label)?.[units] || '—';
    return { na, nb, qa, qb, ta: text(na, qa), tb: text(nb, qb) };
}

export function matchupFacts(a, b, units = 'metric') {
    return rows.map(([key, label, short, read, format]) => {
        const na = Number(read(a)) || 0;
        const nb = Number(read(b)) || 0;
        const field = key === 'size' ? 'length' : key;
        return { key, label, short, ...pair(format, na, nb, units, a.labels?.[field], b.labels?.[field]) };
    });
}

export function mountUnits(root, paintRow, device = globalThis) {
    const button = root.querySelector('[data-units]');
    let saved;
    try { saved = device.localStorage.getItem(preference); } catch { /* Private storage may be blocked. */ }
    let units = preferredUnits(saved, device.navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone);
    const elements = rows.map(([key]) => root.querySelector(`[data-fact="${key}"]`));

    // The server's raw values let the button work before the picker data arrives.
    function showUnits() {
        device.document?.documentElement.classList.toggle('us-units', units === 'imperial');
        button.textContent = units === 'metric' ? 'Switch to lb and mph' : 'Switch to kg and km/h';
        elements.forEach((row, index) => {
            const [, , , , format] = rows[index];
            const { ta, tb } = pair(format, row.dataset.a, row.dataset.b, units, row.dataset.qa, row.dataset.qb);
            row.querySelector('[data-va]').textContent = ta;
            row.querySelector('[data-vb]').textContent = tb;
        });
    }
    button.addEventListener('click', () => {
        units = units === 'metric' ? 'imperial' : 'metric';
        try { device.localStorage.setItem(preference, units); } catch { /* Keep this page's choice. */ }
        showUnits();
    });
    showUnits();

    return (a, b) => {
        matchupFacts(a, b, units).forEach(({ na, nb, ta, tb, qa, qb }, index) => {
            const row = elements[index];
            row.dataset.a = na;
            row.dataset.b = nb;
            row.dataset.qa = qa || '';
            row.dataset.qb = qb || '';
            const max = Math.max(na, nb) || 1;
            paintRow(row, na, nb, ta, tb, 100 * na / max, 100 * nb / max);
        });
    };
}
