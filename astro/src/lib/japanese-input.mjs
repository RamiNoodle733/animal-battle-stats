// A Japanese Enter confirms conversion first. WebKit can send it just after compositionend.
export function japaneseInput(input, go) {
    let composing = false, ended = -Infinity;
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; ended = globalThis.performance.now(); });
    // Only Go's own pointer activation can bypass the post-conversion Enter guard.
    let tap;
    const clear = () => { tap = null; };
    if (go) {
        go.addEventListener('click', event => {
            clear();
            if (event.isTrusted && event.detail > 0 && event.button === 0 && !composing && globalThis.performance.now() - ended < 50)
                tap = { event, value: input.value };
        });
        for (const type of ['compositionstart', 'input', 'keydown', 'invalid']) input.addEventListener(type, clear);
    }
    const editing = event => {
        const click = event.type === 'submit' && tap;
        if (click && click.event.eventPhase === 0) clear();
        if (composing || event.isComposing || event.keyCode === 229) return true;
        if (globalThis.performance.now() - ended >= 50) return false;
        // A native default action runs after click dispatch. A nested requestSubmit does not.
        return !(click && event.isTrusted && event.submitter === go && click.event.eventPhase === 0
            && !click.event.defaultPrevented && click.value === input.value);
    };
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && editing(event)) event.preventDefault();
    });
    return editing;
}
