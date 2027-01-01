// Puts Extreme Diff live in Discord. One secret does it, the bot's token: Discord gives the app's ID and public key
// for it, Cloudflare gets the Worker, and then Discord gets the Worker's address and the command. Safe to repeat.
//
// GitHub runs this with each release (.github/workflows/abs-render-deploy.yml). By hand, after `npm run build`:
//   DISCORD_BOT_TOKEN, CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set, then `node deploy.mjs`
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { appOf, connect } from './src/setup.mjs';

// The address in wrangler.jsonc.
const ADDRESS = 'https://play.animalbattlestats.com';
const here = import.meta.dirname;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A paste often brings a space or an empty line along.
for (const name of ['DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_SECRET']) if (process.env[name]) process.env[name] = process.env[name].trim();
const { DISCORD_BOT_TOKEN, DISCORD_CLIENT_SECRET, DISCORD_ACTIVITY, GITHUB_STEP_SUMMARY } = process.env;
const build = process.env.GITHUB_SHA || `by hand, ${new Date().toISOString()}`;
if (!DISCORD_BOT_TOKEN) throw new Error('DISCORD_BOT_TOKEN is not set.');

const app = await appOf(process.env);
console.log(`The token belongs to the app "${app.name}".`);

// Secrets go to Cloudflare in a file that only this step can read. The app's ID and public key aren't secret.
const folder = mkdtempSync(path.join(tmpdir(), 'abs-discord-'));
const secrets = path.join(folder, 'secrets.json');
try {
    writeFileSync(secrets, JSON.stringify({ DISCORD_BOT_TOKEN, ...(DISCORD_CLIENT_SECRET && { DISCORD_CLIENT_SECRET }) }), { mode: 0o600 });
    const settings = { DISCORD_APP_ID: app.id, DISCORD_PUBLIC_KEY: app.verify_key, BUILD: build, ACTIVITY: DISCORD_ACTIVITY === 'on' && DISCORD_CLIENT_SECRET ? 'on' : 'off' };
    execFileSync(process.execPath, [
        path.join(here, 'node_modules/wrangler/bin/wrangler.js'), 'deploy', '--secrets-file', secrets,
        ...Object.entries(settings).flatMap(([name, value]) => ['--var', `${name}:${value}`])
    ], { cwd: here, stdio: 'inherit' });
} finally { rmSync(folder, { recursive: true, force: true }); }

// The very first time, the address needs a few minutes before it works everywhere.
for (let tries = 0; ; tries += 1) {
    const answer = await fetch(`${ADDRESS}/health`, { signal: AbortSignal.timeout(10000) }).then((response) => response.json(), () => null);
    if (answer?.build === build) break;
    if (tries >= 60) throw new Error(`${ADDRESS} doesn't answer with this build after ten minutes. Last answer: ${JSON.stringify(answer)}`);
    await pause(10000);
}

const picture = `data:image/png;base64,${readFileSync(path.join(here, '.build/icon.png')).toString('base64')}`;
let invite = '';
for (let tries = 1; !invite; tries += 1) {
    // Discord tries the address from its own side, which can take a little longer to see a new one.
    try { invite = await connect(process.env, app, ADDRESS, picture); } catch (error) {
        if (tries >= 5) throw error;
        console.log(`${error.message} Trying again in 30 seconds.`);
        await pause(30000);
    }
}
const words = `Animal Battle Stats is live in Discord. Add it to your account or server at ${invite}`;
console.log(words);
if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${words}\n`);
