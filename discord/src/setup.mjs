// Tells Discord what the command is called and where the game is. The bot's token is all it needs, so whoever
// sets the app up has one thing to paste. Used by deploy.mjs, and safe to repeat.
import { call } from './api.mjs';

export const COMMAND = {
    name: 'extremediff',
    description: 'Post today’s seven animal fights and the board for this server',
    type: 1,
    contexts: [0], // in servers only
    integration_types: [0]
};
// View Channels and Send Messages: enough to keep the board up to date, and nothing else.
const PERMISSIONS = String(1024 + 2048);
const ABOUT = 'The daily animal fight game from animalbattlestats.com. Name an animal that wins each fight, but only just. Type /extremediff to play with your server.';

const refused = (what, { status, body }) => new Error(`Discord ${status ? `answered ${status}` : 'didn’t answer'} ${what}. ${JSON.stringify(body)}`);

// The app the token belongs to: { id, verify_key, name, icon, description, bot, ... }
export async function appOf(env) {
    const answer = await call(env, 'GET', '/applications/@me');
    if (answer.status === 401) throw new Error('Discord doesn’t know this bot token. On the app’s Bot page, press Reset Token, then save the new one as DISCORD_BOT_TOKEN.');
    if (answer.status !== 200) throw refused('when asked which app this is', answer);
    return answer.body;
}

// Discord checks the address itself before it saves it, so the Worker has to be up. Gives back the link that adds
// the app to a server. A picture or a description somebody chose is left alone.
export async function connect(env, app, address, picture = null) {
    const command = await call(env, 'POST', `/applications/${app.id}/commands`, { body: COMMAND });
    if (![200, 201].includes(command.status)) throw refused('to the /extremediff command', command);
    const saved = await call(env, 'PATCH', '/applications/@me', {
        patience: 30000,
        body: {
            interactions_endpoint_url: `${address}/interactions`,
            integration_types_config: { 0: { oauth2_install_params: { scopes: ['applications.commands', 'bot'], permissions: PERMISSIONS } } },
            ...(!app.description && { description: ABOUT }),
            ...(!app.icon && picture && { icon: picture })
        }
    });
    if (saved.status !== 200) throw refused(`to the address ${address}/interactions`, saved);
    // The face next to its messages. The game works without it.
    if (picture && !app.bot?.avatar) await call(env, 'PATCH', '/users/@me', { body: { avatar: picture } });
    return `https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot+applications.commands&permissions=${PERMISSIONS}`;
}
