import fs from 'node:fs';

export const GET = () => new Response(fs.readFileSync('data/rare/abroad/ja/best.json'), { headers: { 'Content-Type': 'application/json' } });
