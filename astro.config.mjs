import { defineConfig } from 'astro/config';
import { DUEL, ROBLOX_IDS } from './astro/src/lib/five.mjs';

const vip = { name: 'abs-vip', hooks: {
    'astro:config:setup': ({ injectRoute }) => {
        if (process.env.PUBLIC_ABS_VIP !== 'on') return;
        injectRoute({ pattern: '/vip', entrypoint: './astro/src/vip/page.astro' });
        injectRoute({ pattern: '/[tongue]/vip', entrypoint: './astro/src/vip/local.astro' });
    }
} };

export default defineConfig({
    integrations: [vip],
    // Only the IDs belong in the site-wide counter. Keep the pictures and copy on game pages.
    vite: {
        cacheDir: '.cache/vite', // each working copy its own: copies that share node_modules hung in each other's cache
        define: { 'import.meta.env.ROBLOX_DUEL': Boolean(DUEL) },
        plugins: [process.env.ABS_TEST_HEARD === '1' && {
            name: 'test-public-road',
            enforce: 'pre',
            transform(source, id) {
                if (id.endsWith('/astro/src/lib/heard.mjs')) return source.replace('export const OPEN = false;', 'export const OPEN = true;');
            }
        }, {
            name: 'roblox-ids',
            load(id) {
                if (id.endsWith('/lib/five.mjs?ids')) return `export const ROBLOX_IDS = ${JSON.stringify(ROBLOX_IDS)};`;
            }
        }]
    },
    site: 'https://animalbattlestats.com',
    srcDir: './astro/src',
    publicDir: './astro/public',
    outDir: './.cache/astro-dist',
    cacheDir: './.cache/astro-cache',
    output: 'static',
    trailingSlash: 'never',
    compressHTML: true,
    build: {
        format: 'file'
    }
});
