// One tab, one question date. Reading a draft never submits it.
export function talkDraft(day) {
    const key = 'abs:talk:' + day;
    return {
        read() { try { return globalThis.sessionStorage.getItem(key) || ''; } catch { return ''; } },
        write(value) {
            try {
                if (value) globalThis.sessionStorage.setItem(key, value);
                else globalThis.sessionStorage.removeItem(key);
                return true;
            } catch { return false; }
        }
    };
}

export const messages = {
    empty: "How were today's seven?",
    contact: 'Leave out contact details, ages and schools.',
    words: 'That word does not work here.',
    long: 'At most {n} characters.',
    many: 'Three comments a day.',
    slow: 'Wait a moment, then send again.'
};

// A guest GET must stay a simple request, including on the fallback server.
export async function request(url, method = 'GET', body) {
    const { ABS_TOKEN, AbortController, setTimeout, clearTimeout, fetch } = globalThis;
    const headers = {};
    if (ABS_TOKEN) headers.Authorization = 'Bearer ' + ABS_TOKEN;
    if (method === 'POST') headers['X-Clock'] = String(new Date().getTimezoneOffset());
    if (body) headers['Content-Type'] = 'application/json';
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20000);
    try {
        const response = await fetch('/api/comments' + url, {
            method, headers, signal: stop.signal, body: JSON.stringify(body)
        });
        const answer = await response.json();
        if (response.ok && answer.success) return answer;
        return { code: answer.code || (response.status === 429 ? 'slow' : 'invalid') };
    } catch {
        return { code: 'offline' };
    } finally {
        clearTimeout(timer);
    }
}
