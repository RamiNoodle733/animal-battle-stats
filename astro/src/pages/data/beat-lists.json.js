// The lists after the first one, which is in the page (components/BeatAnimals.astro): { "2": [20 animals], … }.
import { LISTS } from '../../lib/beat.mjs';
import { beatAnimal } from '../../lib/beat-animals.js';

export function GET() {
    return new Response(JSON.stringify(Object.fromEntries(LISTS.map((list, index) => [index + 1, list.map(beatAnimal)]).slice(1))), { headers: { 'Content-Type': 'application/json' } });
}
