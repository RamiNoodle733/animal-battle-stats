const load = () => import('./contact-field.js');

export function watch(input) {
    input.addEventListener('input', () => load().then(check => check.blocked(input, input.value, false)));
}

export async function blocked(input, value = input.value) {
    return value && (await load()).blocked(input, value, true);
}
