// node scripts/more-animals/build-site.mjs --photos path/to/final
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { existing, here, old, read, slug } from './source.mjs';
import engine from '../../js/battle-engine.js';
import { withTraits } from '../../lib/battle-traits.js';
import { canFight, fight } from '../../astro/src/lib/extreme-diff.mjs';
import { toModel } from '../../astro/src/scripts/fighter.js';

const root = path.resolve(here, '../..');
const prefix = '/images/animals/more/';
const widths = [128, 512];
const blocked = /(?:^|-)(?:piglets?|swine|(?:wild|bush|forest)?(?:pigs?|boars?|hogs?)|warthogs?|peccar(?:y|ies)|javelinas?|babirusas?|suidae|tayassuidae|sus-scrofa)(?:-|$)/;
const directions = new Set(['left', 'right', 'front', 'top']);
const opponents = new Map(old.map(animal => [slug(animal.name), withTraits(animal)]));
const pools = read('../../data/extreme-diff-fighters.json');

// As in barely.js, don't offer a challenge that has no possible close win.
// Only these names need to travel with the edge link renderer.
export function canHold(row) {
    const animal = toModel(row);
    return Object.entries(pools).some(([arena, deck]) => canFight(row, arena) &&
        deck.some(s => fight(engine, animal, opponents.get(s), arena).grade === 'extreme'));
}
// The normal spelling helper skips three-letter words and can rank a longer
// animal with the same last word first. Only add these to this game's rows.
const spellings = {
    duck: ['duk', 'ducc', 'dukc'], chicken: ['chiken'], cow: ['coow', 'cwo'], horse: ['hourse'],
    sheep: ['sheeps', 'shep'], goat: ['gaot'], rat: ['ratt', 'rta'], salmon: ['salmons', 'samon'],
    'golden-retriever': ['golden retriver'], toad: ['toed', 'taod'], dove: ['dov'], kingfisher: ['king fisher', 'kingfiser']
};

export function allowedNames(profile, report = console.warn) {
    const s = slug(profile.name);
    const words = [...(profile.other_names || []), ...(spellings[s] || [])];
    if (!s || [s, profile.scientific_name || ''].some(word => blocked.test(slug(word)))) {
        report('Excluded animal: ' + s);
        return null;
    }
    const available = word => {
        if (blocked.test(slug(word))) { report('Excluded alias for ' + s); return false; }
        const owner = existing.get(slug(word));
        if (owner) report(word + ' already belongs to ' + owner);
        return !owner;
    };
    return available(profile.name) ? { n: profile.name, s, o: [...new Set(words.filter(available))] } : null;
}

function creditOf(photo) {
    if (!photo) return;
    const { title, author, license, licenseUrl, pageUrl } = photo;
    if (![title, author, license, licenseUrl, pageUrl].every(value => typeof value === 'string' && value.trim())) return;
    if (![pageUrl, licenseUrl].every(url => /^https?:\/\//i.test(url) && URL.canParse(url))) return;
    return { title, author, license, licenseUrl, pageUrl };
}

export function compact(profile, names, picture) {
    const { attack: atk, defense: def, agility: agi, stamina: sta, intelligence: int, special: spl, weight_kg: w, traits, type } = profile;
    const { land, water, team, kinds: kd, edges, crowd: cw, crowdMost: cm } = traits;
    if (![atk, def, agi, sta, int, spl, w, land, water].every(Number.isFinite)) throw new Error('Missing ratings for ' + names.s);
    // canFight uses g only for flyers with water level 2. Keep the original
    // ground levels for the engine, including for birds that swim.
    const g = water !== 2 ? undefined : type === 'Bird' ? 'birds'
        : ['Insect', 'Arachnid', 'Arthropod', 'Invertebrate'].includes(type) ? 'bugs' : undefined;
    return { ...names, ...picture, since: profile.since, atk, def, agi, sta, int, spl, w, gr: land * 10 + water, tm: team ? 1 : undefined,
        kd, ed: edges?.map(({ vs, points, why }) => [vs, points, why]), cw, cm, g };
}

async function images(file, s, f, out) {
    if (!directions.has(f)) throw new Error('Unknown facing for ' + s);
    const source = sharp(fs.readFileSync(file));
    const { width, height } = await source.metadata();
    const ar = Math.round(width / height * 1000) / 1000;
    const parts = [];
    for (const width of widths) parts.push(await source.clone().resize({ width }).webp({ quality: 84 }).toBuffer());
    const alpha = await sharp(parts[0]).ensureAlpha().extractChannel('alpha').raw().toBuffer();
    const fill = alpha.reduce((sum, pixel) => sum + pixel, 0) / (255 * alpha.length);
    if (!fill) throw new Error('Empty picture for ' + s);
    const sparse = Math.min(1.3, Math.max(0.88, Math.pow(0.45 / Math.max(fill, 0.05), 0.25)));
    const k = Math.round(Math.sqrt(ar) * sparse * 1000) / 1000;
    const hash = createHash('sha256').update(parts[0]).update(parts[1]).digest('hex').slice(0, 10);
    const [i, m] = widths.map((width, index) => {
        const url = prefix + s + '-' + hash + '-' + width + '.webp';
        fs.writeFileSync(path.join(out, url), parts[index]);
        return url;
    });
    return { i, m, ar, k, f };
}

export async function buildSite(photos, out = root, profiles = read('animals.json'), faces = read('faces.json'), append = false) {
    const manifest = JSON.parse(fs.readFileSync(path.join(photos, 'credits.json'), 'utf8'));
    const bySlug = new Map(manifest.credits.map(photo => [photo.slug, photo]));
    // The Japan folder holds only this intake. Preserve the exact published
    // rows, photo filenames and credits even if aliases in the drafts changed.
    const published = append ? read('../../data/more-animals.json') : [];
    const intake = new Set(profiles.map(a => slug(a.name)));
    const rows = published.filter(a => !intake.has(a.s));
    const existingCredits = append ? read('../../data/more-credits.json') : {};
    const credits = Object.fromEntries(rows.map(({ s }) => [s, existingCredits[s]]));
    const data = path.join(out, 'data');
    const folder = path.join(out, prefix);
    fs.mkdirSync(folder, { recursive: true });
    fs.mkdirSync(data, { recursive: true });
    const previous = append ? new Set(published.filter(a => intake.has(a.s)).flatMap(a => [a.i, a.m])) : null;
    for (const profile of profiles) {
        const names = allowedNames(profile);
        if (!names) continue;
        const { s } = names;
        const file = path.join(photos, 'cutouts', s + '.webp');
        if (!fs.existsSync(file)) continue;
        const credit = creditOf(bySlug.get(s));
        if (!credit) { console.warn('No complete credit for ' + s); continue; }
        const picture = await images(file, s, faces[s] ?? 'front', out);
        rows.push(compact(profile, names, picture));
        credits[s] = credit;
    }
    const json = JSON.stringify(rows);
    if (gzipSync(json).length > 60000) throw new Error('Animal list exceeds 60 KB gzipped');
    fs.writeFileSync(path.join(data, 'more-animals.json'), json + '\n');
    fs.writeFileSync(path.join(data, 'more-credits.json'), JSON.stringify(credits) + '\n');
    const holdable = Object.fromEntries(rows.filter(canHold).map(({ s, n }) => [s, n]));
    fs.writeFileSync(path.join(data, 'more-holdable.json'), JSON.stringify(holdable) + '\n');
    // A repeat with a corrected photo must not grow the Cloudflare upload.
    const current = new Set(rows.flatMap(({ i, m }) => [i, m]));
    for (const name of fs.readdirSync(folder)) {
        if (previous && !previous.has(prefix + name)) continue;
        if (/^[a-z0-9-]+-[a-f0-9]{10}-(128|512)\.webp$/.test(name) && !current.has(prefix + name)) fs.unlinkSync(path.join(folder, name));
    }
    console.log(rows.length + ' credited animals, ' + current.size + ' pictures, ' + gzipSync(json).length + ' bytes gzipped');
    return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { values } = parseArgs({ options: { japan: { type: 'boolean' }, photos: { type: 'string' }, out: { type: 'string' } } });
    if (values.japan) {
        const folder = path.join(root, '.cache/japan-pack');
        const facing = path.join(folder, 'faces.json');
        const faces = fs.existsSync(facing) ? JSON.parse(fs.readFileSync(facing, 'utf8')) : {};
        const profiles = read('animals.json').filter(a => a.since === 12);
        if (profiles.length !== 83) throw new Error('Assemble the Japan profiles first');
        await buildSite(path.join(folder, 'photos'), root, profiles, faces, true);
    } else {
        if (!values.photos) throw new Error('Use --photos FOLDER or --japan');
        await buildSite(values.photos, values.out);
    }
}
