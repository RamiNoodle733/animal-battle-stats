import { rows } from '../../lib/clicks.js';

function field(text) {
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function GET() {
    const lines = ['animal,left,clicks,per_animal,wikipedia'];
    for (const { name, left, clicks, perAnimal, url } of rows) {
        lines.push([field(name), left, clicks, perAnimal, url].join(','));
    }
    return new Response(lines.join('\r\n') + '\r\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
