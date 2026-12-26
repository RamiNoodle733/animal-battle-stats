// Which animals have stripes, live in Australia and so on, by their own names: for the box on those pages (scripts/letter-try.js). "also": plain words
// like "snake" that hold for the list too. The box takes them, the page doesn't show them, as their photo may be of a kind from somewhere else.
import fs from 'node:fs';
import path from 'node:path';

const folder = path.resolve('data', 'rare', 'traits');
export const getStaticPaths = () => fs.readdirSync(folder).map((file) => ({ params: { id: file.replace('.json', '') } }));
export const GET = ({ params }) => new Response(fs.readFileSync(path.join(folder, `${params.id}.json`)), { headers: { 'Content-Type': 'application/json' } });
