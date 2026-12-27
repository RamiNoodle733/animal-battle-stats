// Rare Spawn in another language: the examples of every question (lib/rare-abroad.mjs).
import fs from 'node:fs';
import path from 'node:path';

const folder = path.resolve('data', 'rare', 'abroad');
export const getStaticPaths = () => fs.readdirSync(folder).map((tongue) => ({ params: { tongue } }));
export const GET = ({ params }) => new Response(fs.readFileSync(path.join(folder, params.tongue, 'ladders.json')), { headers: { 'Content-Type': 'application/json' } });
