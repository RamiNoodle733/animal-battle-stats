// A Japanese Enter confirms conversion first. WebKit can send it just after compositionend.
export function japaneseInput(input) {
    let composing = false, ended = -Infinity;
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; ended = globalThis.performance.now(); });
    const editing = event => composing || event.isComposing || event.keyCode === 229 || globalThis.performance.now() - ended < 50;
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && editing(event)) event.preventDefault();
    });
    return editing;
}
