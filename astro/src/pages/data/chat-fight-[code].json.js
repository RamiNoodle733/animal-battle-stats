// The same as chat-fight.json for a chat in another language: /api/fight?lang=de reads chat-fight-de.json.
import { GET as compact } from './animals-lite.json.js';
import { fightDataIn } from '../../lib/chat-fight-data.mjs';

const FILES = import.meta.glob('../../../../data/tongues/??.json', { eager: true, import: 'default' });

export const getStaticPaths = () => Object.keys(FILES).map((path) => ({ params: { code: path.slice(-7, -5) } }));

export async function GET({ params: { code } }) {
    return new Response(JSON.stringify(fightDataIn(await compact().json(), FILES[`../../../../data/tongues/${code}.json`], code)), { headers: { 'Content-Type': 'application/json' } });
}
