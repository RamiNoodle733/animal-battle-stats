// The check loads with the first letter. If it can't load, the form goes on: the server looks at every word again.
let check;
const load = async () => check ||= await import('./contact-field.js').catch(() => null);

export function watch(input) {
    input.addEventListener('input', async () => (await load())?.blocked(input, input.value, false));
}

// A quick second tap waits here too, so a form asks once more afterwards whether it is already busy.
export async function blocked(input, value = input.value) {
    return Boolean(value && (await load())?.blocked(input, value, true));
}
