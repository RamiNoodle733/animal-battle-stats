'use strict';

// Apply the reader copy after parsing and cleaning both old and newly added reports.
// A changed report needs a fresh comparison before we can reuse its combat summary.
function applyProfileCorrections(profiles, { animals }) {
    const result = { ...profiles };
    for (const [slug, { contentHash, weapons, weaknesses, changes = [] }] of Object.entries(animals)) {
        const profile = profiles[slug];
        if (!profile || !contentHash || profile.contentHash !== contentHash) {
            throw new Error(`Review data/profile-corrections.json for the changed report: ${slug}`);
        }
        const next = structuredClone(profile);
        Object.assign(next.combat, { weapons, weaknesses });
        for (const { field, from, set } of changes) {
            const parts = field.split('.');
            const key = parts.pop();
            const parent = parts.reduce((value, part) => value?.[part], next);
            const text = parent?.[key];
            if (typeof text !== 'string' || (!text.includes(from) && !text.includes(set))) {
                throw new Error(`Review data/profile-corrections.json for ${slug}.${field}`);
            }
            parent[key] = text.replace(from, set);
        }
        result[slug] = next;
    }
    return result;
}

module.exports = { applyProfileCorrections };
