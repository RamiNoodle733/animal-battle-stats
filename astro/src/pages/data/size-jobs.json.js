// Build-only list for scripts/images/build-sizes.mjs: who stands in each picture file. scripts/build-production.js removes it.
import { sizeJobs } from '../../lib/sizes.js';

export function GET() {
    return new Response(JSON.stringify(sizeJobs()), { headers: { 'Content-Type': 'application/json' } });
}
