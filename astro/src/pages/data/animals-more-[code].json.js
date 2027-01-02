import fs from 'node:fs';

// One static file per language. A phone downloads just its own file, including
// the translated names, without a second trip for the dictionary.
export function getStaticPaths() {
    return ['de', 'es', 'fr', 'it', 'pl', 'pt', 'ru', 'ja'].map(code => ({ params: { code } }));
}

export function translated(list, names, code) {
    return list.flatMap(row => {
        const name = names[row.s]?.name?.trim();
        if (!name) return [];
        return [{ ...row, en: row.n, n: name[0].toLocaleUpperCase(code) + name.slice(1), o: names[row.s].others || [] }];
    });
}

export function GET({ params: { code } }) {
    const rows = JSON.parse(fs.readFileSync('data/more-animals.json', 'utf8'));
    const file = 'data/tongues/more/' + code + '.json';
    const names = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    return Response.json(translated(rows, names, code));
}
