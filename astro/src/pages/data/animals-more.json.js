import fs from 'node:fs';

export function GET() {
    return new Response(fs.readFileSync('data/more-animals.json'), { headers: { 'Content-Type': 'application/json' } });
}
