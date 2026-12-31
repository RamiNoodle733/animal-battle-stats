import { COUNTED } from '../lib/counted.mjs';
import { live, measure } from './analytics.js';

const root = document.querySelector('.clicks');
const search = root.querySelector('input');
const table = root.querySelector('table');
const body = table.tBodies[0];
const showAll = root.querySelector('.show-all');
const limit = Number(table.dataset.limit);
const fold = name => name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const rows = Array.from(body.rows, row => {
    const left = Number(row.dataset.left);
    const clicks = Number(row.dataset.clicks);
    return { row, values: [fold(row.cells[0].textContent), left, clicks, clicks / left] };
});
let expanded = false;

function filter() {
    const query = fold(search.value.trim());
    let matches = 0;
    for (const { row, values } of rows) {
        const match = values[0].includes(query);
        if (match) matches++;
        row.hidden = !match || (!query && !expanded && matches > limit);
    }
    showAll.hidden = expanded || !!query || matches <= limit;
    root.querySelector('[role="status"]').textContent = matches ? '' : 'No animals found.';
}

root.querySelector('.lookup').hidden = false;
search.addEventListener('input', filter);
showAll.addEventListener('click', () => {
    expanded = true;
    filter();
    rows[limit].row.querySelector('a').focus({ preventScroll: true });
});
for (const head of table.tHead.rows[0].cells) {
    const button = head.querySelector('button');
    button.disabled = false;
    button.addEventListener('click', () => {
        const column = head.cellIndex;
        const ascending = head.getAttribute('aria-sort') !== 'ascending';
        table.querySelector('[aria-sort]').removeAttribute('aria-sort');
        head.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
        rows.sort((a, b) => {
            const x = a.values[column];
            const y = b.values[column];
            const order = column === 0 ? x.localeCompare(y, 'en') : x - y;
            return ascending ? order : -order;
        });
        const fragment = document.createDocumentFragment();
        for (const { row } of rows) fragment.appendChild(row);
        body.appendChild(fragment);
        filter();
    });
}
filter();

// Register this action only on the chart page. Count arrivals once per local day.
COUNTED.add('clicks_play');
root.querySelector('.play a').addEventListener('click', () => measure('clicks_play'));
if (live) {
    try {
        const today = new Date().toDateString();
        if (localStorage.getItem('came_clicks') !== today) {
            localStorage.setItem('came_clicks', today);
            measure('came_clicks');
        }
    } catch { /* Without storage we cannot tell whether this visit was already counted. */ }
}
