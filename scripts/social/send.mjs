// Puts a finished post on Discord. extreme-diff-post.mjs calls this only when told to post.

async function answer(response, what) {
    const body = await response.text();
    if (!response.ok) throw new Error(`${what} said ${response.status}: ${body.slice(0, 300)}`);
    return body ? JSON.parse(body) : {};
}

// A webhook address is the whole key. Free.
export async function discordCheck(env, request = fetch) {
    const hook = await answer(await request(env.DISCORD_WEBHOOK_URL), 'Discord');
    return hook.name;
}

export async function toDiscord({ text, link, alt, picture }, env, request = fetch) {
    const form = new FormData();
    form.set('payload_json', JSON.stringify({
        // Angle brackets keep Discord from adding a second picture for the link.
        content: `${text}\n<${link}>`,
        allowed_mentions: { parse: [] },
        attachments: [{ id: 0, filename: 'extreme-diff.jpg', description: alt }]
    }));
    form.set('files[0]', new Blob([picture], { type: 'image/jpeg' }), 'extreme-diff.jpg');
    const message = await answer(await request(`${env.DISCORD_WEBHOOK_URL}?wait=true`, { method: 'POST', body: form }), 'Discord');
    return { id: message.id };
}
