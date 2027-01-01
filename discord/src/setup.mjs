// Tells Discord which commands are available and where the game is. The bot's token is all it needs, so whoever
// sets the app up has one thing to paste. Used by deploy.mjs, and safe to repeat.
import { call } from './api.mjs';
import { MOST } from '../../astro/src/lib/game-fight.mjs';

export const COMMAND = {
    name: 'extremediff',
    description: 'Post today’s seven animal fights and the board for this server',
    type: 1,
    contexts: [0], // in servers only
    integration_types: [0]
};
export const FIGHTS = {
    feral: { code: 'feral', name: 'FERAL' },
    savannahlife: { code: 'savannah', name: 'Savannah Life' },
    pixelsavannah: { code: 'pixel', name: 'Pixel Savannah' },
    '1v1': { code: '1v1', name: 'real animals' }
};
const commands = [COMMAND, ...Object.entries(FIGHTS).map(([name, game]) => ({
    name, type: 1,
    description: name === '1v1' ? 'Who would win? Two real animals, one on one' : `Who wins a 1v1 in ${game.name}? One animal or a whole pack`,
    contexts: [0, 1, 2], integration_types: [0, 1],
    options: [
        { name: 'first', description: 'First animal', type: 3, required: true, autocomplete: true },
        { name: 'second', description: 'Second animal', type: 3, required: true, autocomplete: true },
        ...(name === '1v1' ? [] : [{ name: 'how_many', description: 'How many of the first animal', type: 4, min_value: 1, max_value: MOST }])
    ]
}))];
export const installUrl = id => `https://discord.com/oauth2/authorize?client_id=${id}`;
// View Channels and Send Messages: enough to keep the board up to date, and nothing else.
const PERMISSIONS = String(1024 + 2048);
const ABOUT = 'Who would win? Type /feral, /savannahlife, /pixelsavannah or /1v1 and two animals. By animalbattlestats.com, not by the games’ makers.';

const refused = (what, { status, body }) => new Error(`Discord ${status ? `answered ${status}` : 'didn’t answer'} ${what}. ${JSON.stringify(body)}`);

// The app the token belongs to: { id, verify_key, name, icon, description, bot, ... }
export async function appOf(env) {
    const answer = await call(env, 'GET', '/applications/@me');
    if (answer.status === 401) throw new Error('Discord doesn’t know this bot token. On the app’s Bot page, press Reset Token, then save the new one as DISCORD_BOT_TOKEN.');
    if (answer.status !== 200) throw refused('when asked which app this is', answer);
    return answer.body;
}

// Discord checks the address itself before it saves it, so the Worker has to be up. Gives back the link that adds
// the app to a user or server. A picture or a description somebody chose is left alone.
export async function connect(env, app, address, picture = null) {
    // Discord must know both installation contexts before it accepts commands that use them.
    const saved = await call(env, 'PATCH', '/applications/@me', {
        patience: 30000,
        body: {
            interactions_endpoint_url: `${address}/interactions`,
            integration_types_config: {
                0: { oauth2_install_params: { scopes: ['applications.commands', 'bot'], permissions: PERMISSIONS } },
                1: { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } }
            },
            ...(!app.description && { description: ABOUT }),
            ...(!app.icon && picture && { icon: picture })
        }
    });
    if (saved.status !== 200) throw refused(`to the address ${address}/interactions`, saved);
    const registered = await call(env, 'PUT', `/applications/${app.id}/commands`, { body: commands });
    if (registered.status !== 200) throw refused('to the global commands', registered);
    // The face next to its messages. The game works without it.
    if (picture && !app.bot?.avatar) await call(env, 'PATCH', '/users/@me', { body: { avatar: picture } });
    return installUrl(app.id);
}
