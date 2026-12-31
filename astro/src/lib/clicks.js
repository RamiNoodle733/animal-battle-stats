import data from '../../../data/clicks.json';

export const { month, animals, more } = data;
export const wikipedia = title => 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'));
export const rows = data.rows.map(({ name, left, clicks, wiki }) => ({
    name, left, clicks, perAnimal: clicks / left, url: wikipedia(wiki)
}));
