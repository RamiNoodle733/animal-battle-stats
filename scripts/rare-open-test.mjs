// CI only. Exercise the enabled server without changing the release file.
import { registerHooks } from 'node:module';

const target = new URL('../astro/src/lib/heard.mjs', import.meta.url).href;
registerHooks({
    load(url, context, next) {
        const result = next(url, context);
        if (url !== target) return result;
        return { ...result, source: result.source.toString().replace('export const OPEN = false;', 'export const OPEN = true;') };
    }
});
