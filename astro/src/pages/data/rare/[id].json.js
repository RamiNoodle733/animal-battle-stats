// The answers of one question of the try-out /try/rare-spawn (lib/rare.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { ASKS } from '../../../lib/rare.mjs';

export const getStaticPaths = () => [...Object.keys(ASKS), 'known'].map((id) => ({ params: { id } }));
export function GET({ params }) {
    return new Response(fs.readFileSync(path.resolve('data', 'rare', `${params.id}.json`)), { headers: { 'Content-Type': 'application/json' } });
}
