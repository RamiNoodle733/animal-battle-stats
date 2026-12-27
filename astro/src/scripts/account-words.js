// Read just the account lines. A game can have a different language from the browser.
const files = import.meta.glob('../../../data/tongues/account/??.json');
export async function accountWords(code) {
    const load = files[`../../../data/tongues/account/${code}.json`];
    const lines = load ? (await load()).default.lines : {};
    return (line) => lines[line] || line;
}
