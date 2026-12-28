import { authApi } from './site.js';

// The trial line and the two doors can appear in the same game on the same page.
let request;
export function foreverPrice() {
    return request ||= authApi('vip').then(({ ok, body }) => {
        const offers = ok && body?.data?.offers;
        const price = Array.isArray(offers) && offers.find(offer => offer?.plan === 'forever')?.price;
        return typeof price === 'string' ? price.trim() : '';
    }).catch(() => '');
}
