import { join } from 'node:path';
import { articles, checkpoint, client, item, languages, options } from './cloud-common.mjs';

const size = /\d[\s-]*(?:µm|mm|cm|dm|m|ft|feet|foot|yards?|yd|inches|inch|in(?=\s*(?:[).,;]|long|length|height|tall|wide|deep))|(?:milli|centi|deci)?met(?:er|re)s?|mg|g|kg|lb[s]?|oz|(?:milli|kilo)?gram(?:me)?s?|ounces?|pounds?|tonnes?|tons?|km\/h|kmh|mph|kph|m\/s|knots?|(?:kilo)?met(?:er|re)s? per (?:second|hour)|miles per hour|psi|newtons?|kilonewtons?|kN|MPa)\b(?![²³])/i;
const count = String.raw`\b(?:\d+(?:,\d{3})*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b`;
const age = new RegExp(count + String.raw`[\s-]*(?:years?|yrs?|months?|weeks?|days?)\b(?!\s+ago)`, 'i');
const young = new RegExp(count + String.raw`(?: [\w-]+){0,5} (?:eggs?|young|offspring|pups?|cubs?|kittens?|calves|chicks?|hatchlings)\b` +
    String.raw`|\b(?:litters?|clutch(?:es)?|gives? birth to)\b.{0,45}` + count, 'i');

function measured(line) {
    // Exclude bulk harvests, emissions, density and flight altitude from individual measurements.
    const bulk = /\b(?:exports?|exported|harvests?|total catch|emissions?|methane|stocking densities|altitude|elevation)\b|\b(?:kg|g)\/m[²³23]/i;
    const duration = /\b(?:age[ds]?|old|lives?|lived|living|natural life|life span|lifespan|longevity|survive[sd]?|maturity|oldest|wean\w*|captivity|expectancy)\b/i;
    return (size.test(line) && !bulk.test(line)) ||
        (/\d\s*N\b/.test(line) && /bite|jaw/i.test(line)) ||
        (age.test(line) && duration.test(line)) || young.test(line);
}

export function sentences(extract, limit = 40) {
    const found = [];
    let heading = 'Lead';
    for (const raw of (extract || '').split(/\r?\n/)) {
        const line = raw.trim().replace(/\s+/g, ' ').replace(/([a-z)])\.(?=[A-Z][a-z])/g, '$1. ');
        const section = line.match(/^(={2,6})\s*(.+?)\s*\1$/);
        if (section) {
            heading = section[2];
            continue;
        }
        // Only split at whitespace. Protect initials in scientific names and common abbreviations.
        for (const text of line.split(/(?<!\b[A-Z]\.)(?<!\b(?:e\.g|i\.e|Dr|Mr|ca|approx|vs)\.)(?<=[.!?]["”']?)\s+/u)) {
            if (found.length >= limit) return found;
            if (measured(text)) found.push({ heading, text });
        }
    }
    return found;
}

const properties = {
    P2067: 'mass', P2043: 'length', P2048: 'height', P2049: 'width', P2050: 'wingspan',
    P2052: 'speed', P4214: 'maximumLifeSpan', P2250: 'lifeExpectancy'
};
const units = {
    Q11570: 'kg', Q41803: 'g', Q11573: 'm', Q174728: 'cm', Q174789: 'mm',
    Q577: 'year', Q5151: 'month', Q573: 'day', Q180154: 'km/h', Q182429: 'm/s'
};
const sexes = { Q6581097: 'male', Q6581072: 'female', Q44148: 'male', Q43445: 'female' };

export function facts(entity) {
    const labels = {}, aliases = {}, measurements = [];
    for (const lang of languages) {
        if (entity.labels?.[lang]) labels[lang] = entity.labels[lang].value;
        aliases[lang] = (entity.aliases?.[lang] || []).map(a => a.value);
    }
    for (const [property, measure] of Object.entries(properties)) {
        for (const claim of entity.claims[property] || []) {
            const value = claim.mainsnak.datavalue?.value;
            if (claim.rank === 'deprecated' || !value?.amount) continue;
            const unitId = value.unit.split('/').at(-1);
            const sex = ['P21', 'P518', 'P642'].flatMap(key => claim.qualifiers?.[key] || [])
                .map(q => q.datavalue?.value?.id).filter(id => sexes[id]).map(id => sexes[id]);
            measurements.push({ property, measure, ...value, unitLabel: units[unitId] || unitId,
                sex: [...new Set(sex)], statement: claim.id });
        }
    }
    return { id: entity.id, url: 'https://www.wikidata.org/wiki/' + entity.id, labels, aliases, measurements };
}

export async function collectFacts(animal, get) {
    const { slug, name, species } = animal;
    const errors = [], sources = [], items = [];
    const pages = await articles(animal, get, errors, true);
    let remaining = 40;
    for (const page of pages) {
        const revision = page.revisions?.[0]?.revid;
        const url = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replaceAll(' ', '_'));
        const matches = sentences(page.extract, remaining);
        remaining -= matches.length;
        sources.push({ requested: page.requested, title: page.title, revision, url,
            permalink: revision ? 'https://en.wikipedia.org/w/index.php?oldid=' + revision : url,
            item: page.pageprops?.wikibase_item, sentences: matches });
    }
    const ids = new Set(sources.map(s => s.item).filter(Boolean));
    if (!ids.size) ids.add(animal.id);
    for (const id of ids) {
        const entity = await item(id, get, errors);
        if (entity) items.push(facts(entity));
    }
    return { slug, name, species, articles: sources, items, errors };
}

async function main() {
    const { shard, out, animals } = options();
    const get = client();
    const result = { shard, animals: [], missing: [] };
    for (const animal of animals) {
        const row = await collectFacts(animal, get);
        result.animals.push(row);
        if (!row.articles.length) result.missing.push(row.slug);
        checkpoint(join(out, 'facts', shard + '.json'), result);
        console.log(row.slug, row.articles.length, 'articles,', row.items.length, 'items,', row.errors.length, 'errors');
    }
    if (result.missing.length === animals.length) process.exitCode = 1;
}

if (import.meta.main) main();
