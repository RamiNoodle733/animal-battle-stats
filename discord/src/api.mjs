// Discord's web API. Used by the Worker and by deploy.mjs, so nothing here may need the site's files.

// { status, body }. Waits out one short rate limit; status 0 means Discord could not be reached.
export async function call(env, method, path, { body, form, bearer, patience = 6000 } = {}, again = true) {
    try {
        const response = await fetch((env.DISCORD_API || 'https://discord.com/api/v10') + path, {
            method,
            headers: {
                'User-Agent': 'DiscordBot (https://animalbattlestats.com, 1)',
                ...(!form && { Authorization: bearer ? `Bearer ${bearer}` : `Bot ${env.DISCORD_BOT_TOKEN}` }),
                ...(body && { 'Content-Type': 'application/json' })
            },
            body: form ? new URLSearchParams(form) : body && JSON.stringify(body),
            signal: AbortSignal.timeout(patience)
        });
        const answer = await response.json().catch(() => null);
        if (response.status === 429 && again && answer?.retry_after <= 5) {
            await new Promise((resolve) => setTimeout(resolve, answer.retry_after * 1000));
            return await call(env, method, path, { body, form, bearer, patience }, false);
        }
        return { status: response.status, body: answer };
    } catch { return { status: 0, body: null }; }
}
