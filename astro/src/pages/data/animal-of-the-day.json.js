// Every day of /animal-of-the-day. The page carries the days around its own release and only asks for this beyond them.
import { dayEntry, first, howMany } from '../../lib/animal-days.js';

export const GET = () => new Response(JSON.stringify({ first, list: Array.from({ length: howMany }, (_, index) => dayEntry(first + index)) }), { headers: { 'Content-Type': 'application/json' } });
