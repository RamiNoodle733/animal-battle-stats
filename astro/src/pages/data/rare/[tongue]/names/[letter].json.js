// The animals' names in another language, one file for each first letter (lib/rare-abroad.mjs).
import fs from 'node:fs';
import path from 'node:path';

const folder = path.resolve('data', 'rare', 'abroad');
export const getStaticPaths = () => fs.readdirSync(folder).flatMap((tongue) => fs.readdirSync(path.join(folder, tongue, 'names')).map((file) => ({ params: { tongue, letter: file.replace('.json', '') } })));
export const GET = ({ params }) => new Response(fs.readFileSync(path.join(folder, params.tongue, 'names', `${params.letter}.json`)), { headers: { 'Content-Type': 'application/json' } });
