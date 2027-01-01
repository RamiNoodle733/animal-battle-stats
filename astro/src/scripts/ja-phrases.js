// A Japanese line breaks after 、 and 。: every part stays in one piece while it fits, in every browser.
// Where that isn't enough, the parts come as a list.
export function inPhrases(node, text) {
    const parts = Array.isArray(text) ? text : text.match(/[^、。？！]+[、。？！]*/g);
    node.replaceChildren(...parts.map(part => Object.assign(document.createElement('span'), { className: 'phrase', textContent: part })));
}
