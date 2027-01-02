// The names 初耳アニマル looks for at the end of one it doesn't know (scripts/rare-abroad/tails.mjs).
import fs from 'node:fs';
import path from 'node:path';

export const getStaticPaths = () => [{ params: { tongue: 'ja' } }];
export const GET = ({ params }) => new Response(JSON.stringify(JSON.parse(fs.readFileSync(path.resolve('data', 'rare', 'abroad', params.tongue, 'tails.json'), 'utf8'))), { headers: { 'Content-Type': 'application/json' } });
