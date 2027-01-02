import { readFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const USER_AGENT = 'AnimalBattleStatsAssetReview/1.0 (https://animalbattlestats.com/about)';
const list = JSON.parse(readFileSync(new URL('list.json', import.meta.url), 'utf8'));
export const languages = 'en de es fr it pt nl pl ru sv tr id ja ar'.split(' ');

export function shardAnimals(shard) {
    if (!Number.isInteger(shard) || shard < 1 || shard > 13 || list.length !== 650) {
        throw new Error('Expected --shard 1..13 and 650 animals');
    }
    return list.slice((shard - 1) * 50, shard * 50);
}

export function options() {
    const { values } = parseArgs({ options: { shard: { type: 'string' }, out: { type: 'string' }, again: { type: 'string' } } });
    const shard = Number(values.shard);
    const out = values.out || join('.cache', 'more-animals', String(shard));
    if (!values.again) return { shard, animals: shardAnimals(shard), out };
    // A second, deeper search for the animals nobody found a good photo of: { slug: [page numbers already looked at] }, 25 to a shard.
    const again = JSON.parse(readFileSync(values.again, 'utf8'));
    const all = Array.from({ length: 13 }, (_, i) => shardAnimals(i + 1)).flat().filter(({ slug }) => again[slug]);
    return { shard, animals: all.slice((shard - 1) * 25, shard * 25), out, again };
}

export function checkpoint(file, data) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n');
    renameSync(file + '.tmp', file);
}

// All callers await each request, including the body, before starting another.
export function client(request = fetch, wait = sleep) {
    let next = 0;
    return async function get(url, binary = false) {
        for (let attempt = 0; attempt < 3; attempt++) {
            await wait(Math.max(0, next - Date.now()));
            let response, failure;
            try {
                response = await request(url, {
                    headers: { 'User-Agent': USER_AGENT },
                    signal: AbortSignal.timeout(30000)
                });
                if (!response.ok) {
                    await response.body?.cancel();
                    failure = 'HTTP ' + response.status;
                } else if (binary) {
                    return Buffer.from(await response.arrayBuffer());
                } else {
                    const body = await response.json();
                    if (!body.error) return body;
                    failure = body.error.code || 'API error';
                }
            } catch {
                failure = 'connection or response error';
            } finally {
                next = Date.now() + 250;
            }
            const retry = response?.headers.get('retry-after');
            if (retry) next = Math.max(next, /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry) || 0);
            if (attempt === 2 || (response && response.status >= 400 && response.status < 500 &&
                ![408, 429].includes(response.status))) throw new Error(failure);
            next = Math.max(next, Date.now() + [1500, 4000][attempt]);
        }
    };
}

export function api(host, params) {
    return 'https://' + host + '/w/api.php?' + new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2', ...params
    });
}

export async function attempt(errors, source, operation) {
    try {
        return await operation();
    } catch (error) {
        errors.push({ source, reason: error.message });
        return null;
    }
}

export function breed(animal) {
    return ['Canis familiaris', 'Felis catus'].includes(animal.species);
}

// A title like Duck may be a group. Keep breed-specific sources ahead of shared ones.
export async function articles(animal, get, errors, withText) {
    const pages = [];
    const seen = new Set();
    const key = title => title.replaceAll('_', ' ').toLowerCase();
    const breedTitle = { akita: 'Akita (dog breed)', chihuahua: 'Chihuahua (dog breed)' }[animal.slug];
    const titles = [animal.species, animal.representative, animal.title, animal.name];
    if (breed(animal)) titles.unshift(breedTitle || animal.representative || animal.title);
    else if (!withText && animal.representative) titles.unshift(animal.representative);
    for (const title of titles) {
        if (!title || seen.has(key(title))) continue;
        seen.add(key(title));
        const result = await attempt(errors, title, () => get(api('en.wikipedia.org', {
            titles: title, redirects: '1', prop: 'pageprops|pageimages|revisions' + (withText ? '|extracts' : ''),
            rvprop: 'ids', piprop: 'name', ...(withText && { explaintext: '1', exsectionformat: 'wiki' })
        })));
        const page = result?.query?.pages?.[0];
        if (!page?.pageid || page.pageprops?.disambiguation !== undefined) continue;
        if (withText && !page.extract) errors.push({ source: title, reason: 'empty article extract' });
        seen.add(key(page.title));
        if (!pages.some(p => p.pageid === page.pageid)) pages.push({ ...page, requested: title });
        if (!withText && pages.length) break;
    }
    return pages;
}

export async function item(id, get, errors) {
    if (!/^Q\d+$/.test(id)) return null;
    const result = await attempt(errors, id, () => get(api('www.wikidata.org', {
        action: 'wbgetentities', ids: id, props: 'labels|aliases|claims|sitelinks',
        sitefilter: 'commonswiki', languages: languages.join('|')
    })));
    const entity = result?.entities?.[id];
    if (!entity?.claims) {
        if (result) errors.push({ source: id, reason: 'missing item' });
        return null;
    }
    return entity;
}
