// Only loaded when Discord opens the page as an Activity: asks Discord for a one-time code that names the
// player. The Worker trades it for their play link (src/worker.mjs), so nothing here is trusted.
import { DiscordSDK } from '@discord/embedded-app-sdk';

export async function signIn() {
    // Discord serves an Activity from <application id>.discordsays.com, so the id needs no copy here.
    const id = location.hostname.split('.')[0];
    const discord = new DiscordSDK(id, { disableConsoleLogOverride: true });
    const answered = await Promise.race([discord.ready().then(() => true), new Promise((resolve) => setTimeout(resolve, 20000))]);
    if (!answered) throw new Error('Discord didn’t answer. Close the game and open it again.');
    const { code } = await discord.commands.authorize({ client_id: id, response_type: 'code', state: '', prompt: 'none', scope: ['identify'] });
    return { code, instance: discord.instanceId };
}
