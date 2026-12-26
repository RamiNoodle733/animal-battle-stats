// Who took the photos of Way Too Close (/guess-the-animal), shown once an animal is found: { photo's id: [who, license, its terms, the photo] }.
import photos from '../../../../data/zoom.json';
import credits from '../../../../data/image-credits.json';
import { unhide } from '../../lib/again.mjs';

export function GET() {
    const list = photos.map(({ id }) => {
        const { artist, license, licenseUrl, sourcePage } = credits.animals[unhide(id)];
        return [id, [artist.replace(/\s*\(\s*https?:[^)]*\)/g, '').trim(), license, licenseUrl || '', sourcePage]];
    });
    return new Response(JSON.stringify(Object.fromEntries(list)), { headers: { 'Content-Type': 'application/json' } });
}
