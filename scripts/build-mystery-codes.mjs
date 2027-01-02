// node scripts/build-mystery-codes.mjs : after a new animal at the end of data/mystery-fighters.json
import fs from 'node:fs';
import { codeOf } from '../astro/src/lib/mystery-code.mjs';

const { first, order } = JSON.parse(fs.readFileSync('data/mystery-fighters.json', 'utf8'));
fs.writeFileSync('data/mystery-codes.json', JSON.stringify({ first, order: order.map(codeOf).join('') }) + '\n');
