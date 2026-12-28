import { measure } from './analytics.js';

export async function shareGame(words, url, type, node, copied = 'Copied.') {
    const tell = (line) => { node.textContent = line; };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text: words, url }); measure('share', { method: 'native', content_type: type }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText([words, url].filter(Boolean).join('\n'));
        measure('share', { method: 'copy', content_type: type });
        tell(copied);
    } catch { tell(url); }
}
