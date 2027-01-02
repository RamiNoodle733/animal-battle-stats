import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { api, articles, attempt, breed, checkpoint, client, item, options } from './cloud-common.mjs';

function plain(value) {
    return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/\S+@\S+\.\S+/g, '').replace(/\s+/g, ' ').trim();
}

export function licenseAddress(license, address, terms = '') {
    if (/\b(?:nc|nd|non[ -]?commercial|no[ -]?deriv\w*|fair use|all rights reserved)\b/i.test(terms)) return null;
    const by = license.match(/^CC[ -]BY([ -]SA)?[ -](1\.0|2\.0|2\.5|3\.0|4\.0)(?:[ -]([a-z]{2,3}))?$/i);
    let path;
    if (by) path = 'licenses/by' + (by[1] ? '-sa' : '') + '/' + by[2] + '/' + (by[3] ? by[3].toLowerCase() + '/' : '');
    else if (/^CC0(?: 1\.0)?$/i.test(license)) path = 'publicdomain/zero/1.0/';
    else if (/^(?:public domain|PDM(?: 1\.0)?)$/i.test(license)) path = 'publicdomain/mark/1.0/';
    else return null;
    const base = 'https://creativecommons.org/' + path;
    if (!address) return base;
    const normalized = address.replace(/^http:\/\//, 'https://').replace(/\/?$/, '/');
    if (!normalized.startsWith(base) || !/^(?:deed(?:\.[\w-]+)?\/)?$/.test(normalized.slice(base.length))) return null;
    return base;
}

const exclusions = [
    /\b(?:drawings?|drawn|illustrat\w*|paint\w*|artworks?|sketch\w*|engrav\w*|lithographs?|diagrams?|maps?|range map|logos?|icons?|cartoons?|renders?|3d|ai generated|models?|replica\w*)\b/i,
    /\b(?:skelet\w*|skulls?|bones?|fossils?|museums?|specimens?|taxiderm\w*|stuffed|mounted|preserved|skins?|dead|carcass\w*|statues?|sculpt\w*|toys?|plush\w*|stamps?|postage|postcards?|coins?)\b/i,
    /\b(?:food|dishes|cooked|grilled|fried|baked|roast\w*|fillets?|steaks?|meat|meals?|recipes?|seafood|sushi|markets?|for sale|eggs?|clutches|nests?|roe|caviar|molehills?)\b/i,
    /\b(?:humans?|people|persons?|men|man|woman|women|child\w*|kids?|boys?|girls?|babies|family portrait|faces?|hands?|holding|held by|caught|catch of|fisher\w*|anglers?|hunters?|farmers?|riders?|tourists?|divers?|zookeepers?|workers?|wife|husband|selfie|portraits? of people)\b/i,
    /\b(?:portraits?|artists?|researchers?|scientists?|swimmers?|crowds?|visitors?|angling|biosampling|taxidermy|trench|award winner|posters?|postmarks?)\b/i,
    /\b(?:herd|flock|school|pair|group) of\b|\b(?:mixed pairs|mating|copulating)\b/i
];

export function allowedSubject(text) {
    const words = text.replace(/[_-]/g, ' ');
    return !exclusions.some(pattern => pattern.test(words));
}

export function mediaUrl(value) {
    return /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(value);
}

export function candidate(page, source) {
    const image = page.imageinfo?.[0];
    if (!image || !(image.width >= 1200 && image.height > 0) ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(image.mime) ||
        !mediaUrl(image.url) || !mediaUrl(image.thumburl)) return null;
    const field = key => plain(image.extmetadata?.[key]?.value);
    const license = field('LicenseShortName');
    const licenseUrl = licenseAddress(license, field('LicenseUrl'), field('UsageTerms') + ' ' + field('License'));
    const author = field('Artist') || field('Attribution');
    const description = field('ImageDescription');
    const categories = field('Categories');
    if (!author || !licenseUrl || field('Restrictions') ||
        !allowedSubject([page.title, field('ObjectName'), description, categories].join(' '))) return null;
    return {
        source, title: page.title, pageId: page.pageid,
        pageUrl: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(page.title.replaceAll(' ', '_')),
        author, license, licenseUrl, credit: field('Credit'), attribution: field('Attribution'),
        originalUrl: image.url, thumbnailUrl: image.thumburl, mime: image.mime, width: image.width,
        height: image.height, bytes: image.size, description, categories
    };
}

export async function findPhotos(animal, get, errors, seen) {
    const [page] = await articles(animal, get, errors, false);
    const entity = await item(page?.pageprops?.wikibase_item || animal.photoId || animal.id, get, errors);
    const claim = key => entity?.claims[key]?.find(c => c.rank !== 'deprecated')?.mainsnak.datavalue?.value;
    const category = claim('P373') || entity?.sitelinks?.commonswiki?.title?.replace(/^Category:/, '') || animal.species;
    const target = animal.representative || animal.name;
    const search = '"' + animal.species + '"' + (breed(animal) ? ' "' + target + '"' : '');
    const files = [...new Set([page?.pageimage || page?.pageprops?.page_image_free, claim('P18')]
        .filter(Boolean).map(name => 'File:' + name.replaceAll('_', ' ')))];
    const words = query => ({ generator: 'search', gsrsearch: query, gsrnamespace: '6', gsrlimit: '50' });
    const queries = seen ? [
        ['deep', words(`deepcat:"${category}" filemime:image/jpeg`)],
        ['words', words(`intitle:"${target}" (standing OR walking OR running OR side OR profile OR whole)`)],
        ['species', words(`"${animal.species}" filemime:image/jpeg`)]
    ] : [
        ...(files.length ? [['article', { titles: files.join('|') }]] : []),
        ['category', { generator: 'categorymembers', gcmtitle: 'Category:' + category,
            gcmtype: 'file', gcmlimit: '40' }],
        ['search', { generator: 'search', gsrsearch: search, gsrnamespace: '6', gsrlimit: '30' }]
    ];
    const pool = new Map();
    for (const [source, query] of queries) {
        const result = await attempt(errors, source, () => get(api('commons.wikimedia.org', {
            ...query, prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '640'
        })));
        for (const file of result?.query?.pages || []) {
            const photo = candidate(file, source);
            if (photo && !pool.has(photo.originalUrl) && !seen?.includes(photo.pageId)) pool.set(photo.originalUrl, photo);
        }
    }
    function priority(photo) {
        const text = (photo.title + ' ' + photo.description).toLowerCase().replaceAll('_', ' ');
        return (photo.source === 'article' ? 12 : 0) + (text.includes(animal.species.toLowerCase()) ? 5 : 0) +
            (text.includes(target.toLowerCase()) ? 4 : 0) +
            (photo.width > photo.height ? 1 : 0) + (seen && /standing|walking|side view|profile|full body/.test(text) ? 4 : 0) - (/close.up|head shot|detail/i.test(text) ? 6 : 0);
    }
    return [...pool.values()].sort((a, b) => priority(b) - priority(a));
}

export async function collectPhotos(animal, get, out, seen) {
    const { slug, name, species, kind } = animal;
    const errors = [], candidates = [];
    const pool = await findPhotos(animal, get, errors, seen);
    mkdirSync(join(out, 'thumbs'), { recursive: true });
    for (const photo of pool.slice(0, seen ? 24 : 14)) {
        const thumbnail = 'thumbs/' + slug + '-' + (candidates.length + 1) + '.png';
        const ok = await attempt(errors, photo.title, async () => {
            const data = await get(photo.thumbnailUrl, true);
            // Commons rounds thumbnail requests up to a supported size.
            await sharp(data).rotate().resize({ width: 640 }).png().toFile(join(out, thumbnail));
            return true;
        });
        if (ok) candidates.push({ ...photo, thumbnail });
    }
    return { slug, name, species, kind, candidates, errors };
}

async function main() {
    const { shard, out, animals, again } = options();
    if (!animals.length) return console.log('nothing left for shard', shard);
    const get = client();
    const result = { shard, animals: [], missing: [] };
    for (const animal of animals) {
        const row = await collectPhotos(animal, get, out, again?.[animal.slug]);
        result.animals.push(row);
        if (!row.candidates.length) result.missing.push(row.slug);
        checkpoint(join(out, 'candidates.json'), result);
        console.log(row.slug, row.candidates.length, 'photos,', row.errors.length, 'errors');
    }
    if (result.missing.length === animals.length) process.exitCode = 1;
}

if (import.meta.main) main();
