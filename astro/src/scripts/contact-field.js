import { contactIn, nameWarning, postWarning } from '../lib/contact.mjs';
import lines from '../../../data/tongues/contact/lines.json';

const notes = new WeakMap();

export function blocked(input, value, show) {
    const name = input.tagName !== 'TEXTAREA';
    const found = contactIn(value, { name });
    if (input.value.trim() !== value.trim()) return true;
    let note = notes.get(input);
    if (!found) {
        note?.remove();
        return false;
    }
    if (!note) {
        note = document.createElement('small');
        note.setAttribute('role', 'alert');
        note.style.cssText = 'display:block;white-space:normal;line-height:1.35;grid-column:1/-1;overflow-wrap:anywhere';
        notes.set(input, note);
    }
    const language = input.closest('[lang]')?.lang.split('-')[0];
    note.textContent = lines[language]?.[Number(name)] || (name ? nameWarning : postWarning);
    if (!note.isConnected) {
        if (input.closest('.lw-box, .xl-new')) input.parentElement.append(note);
        else input.after(note);
    }
    if (show) note.scrollIntoView({ block: 'nearest' });
    return true;
}
