import fs from 'node:fs';

export const GET = () => new Response(fs.readFileSync('data/boards.json'), { headers: { 'Content-Type': 'application/json' } });
