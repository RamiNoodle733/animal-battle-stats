// What the Worker reads to answer !fight in another language (edge/chat-fight.mjs): /data/chat-fight-de.json.
import fs from 'node:fs';
import path from 'node:path';
import { GET as compact } from './animals-lite.json.js';
import { fightData } from '../../lib/chat-fight-data.mjs';
import { FIGHT_TONGUES } from '../../lib/chat-fight-tongues.mjs';

const names = (code) => JSON.parse(fs.readFileSync(path.resolve('data/tongues', `${code}.json`), 'utf8'));

export const getStaticPaths = () => Object.keys(FIGHT_TONGUES).map((lang) => ({ params: { lang } }));

export async function GET({ params }) {
    return new Response(JSON.stringify(fightData(await compact().json(), params.lang, names(params.lang))), { headers: { 'Content-Type': 'application/json' } });
}
