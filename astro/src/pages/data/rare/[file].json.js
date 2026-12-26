// Rare Spawn: the examples of every question, and who took its photos (lib/rare.mjs).
import fs from 'node:fs';
import path from 'node:path';

export const getStaticPaths = () => ['ladders', 'credits'].map((file) => ({ params: { file } }));
export const GET = ({ params }) => new Response(fs.readFileSync(path.resolve('data', 'rare', `${params.file}.json`)), { headers: { 'Content-Type': 'application/json' } });
