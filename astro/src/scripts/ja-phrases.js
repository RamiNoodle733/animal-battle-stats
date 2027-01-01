// A Japanese line breaks after 、 and 。: every part stays in one piece while it fits, in every browser.
export function inPhrases(node, text) {
    node.replaceChildren(...text.match(/[^、。？！]+[、。？！]*/g).map(part => Object.assign(document.createElement('span'), { className: 'phrase', textContent: part })));
}
