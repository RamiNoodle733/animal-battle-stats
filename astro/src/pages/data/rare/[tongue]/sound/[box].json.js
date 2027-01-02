// The names 初耳アニマル knows by their sound, in 256 small files (lib/ja-sound.mjs).
import fs from 'node:fs';
import path from 'node:path';

const folder = path.resolve('data', 'rare', 'abroad', 'ja', 'sound');
export const getStaticPaths = () => fs.readdirSync(folder).map((file) => ({ params: { tongue: 'ja', box: file.replace('.json', '') } }));
export const GET = ({ params }) => new Response(JSON.stringify(JSON.parse(fs.readFileSync(path.join(folder, params.box + '.json'), 'utf8'))), { headers: { 'Content-Type': 'application/json' } });
