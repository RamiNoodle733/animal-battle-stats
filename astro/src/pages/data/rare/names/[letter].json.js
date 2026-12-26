// Every animal name Rare Spawn knows, one file for each first letter (lib/rare.mjs).
import fs from 'node:fs';
import path from 'node:path';

const folder = path.resolve('data', 'rare', 'names');
export const getStaticPaths = () => fs.readdirSync(folder).map((file) => ({ params: { letter: file.replace('.json', '') } }));
export const GET = ({ params }) => new Response(fs.readFileSync(path.join(folder, `${params.letter}.json`)), { headers: { 'Content-Type': 'application/json' } });
