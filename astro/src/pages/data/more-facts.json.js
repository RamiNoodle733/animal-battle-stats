// The second and third fact of every animal, for /random-animal-facts.
import { pool, typeset } from '../../lib/random-animals.js';
import words from '../../../../data/animal-words.json';

export const GET = () => new Response(JSON.stringify(Object.fromEntries(pool.map(({ slug }) => [slug, words[slug].facts.map(typeset)]))), { headers: { 'Content-Type': 'application/json' } });
