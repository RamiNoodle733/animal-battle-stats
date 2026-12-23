# Extreme Diff in Discord: setup

A friend types `/extremediff`, the day's seven fights appear in the channel, everyone presses **Play**, and one message
keeps the board. Anyone in a server the app is added to can play. Discord doesn't have to approve anything for that.

**It is switched off until step 3.** Without the token, a release skips it.

## Turning it on

1. **Make the app.** Open https://discord.com/developers/applications?new_application=true, name it `Extreme Diff` and
   press **Create**.
2. **Copy its token.** On the page **Bot**, press **Reset Token**, then **Copy**. Leave everything else as it is.
3. **Paste it, once.** Open https://github.com/RamiNoodle733/animal-battle-stats/settings/secrets/actions/new. Name:
   `DISCORD_BOT_TOKEN`. Secret: paste. Press **Add secret**. The token goes nowhere else: whoever has it controls the bot.
4. **Start it.** The next release does this by itself. To do it right away:
   `gh workflow run abs-render-deploy.yml --ref claude/abs-render-host -f only_discord=true`.
   The run's summary shows the link that adds the app to a server.
5. **Add it to your server.** Open that link, pick the server, press **Authorize**. Type `/extremediff` in a channel.

Everything else happens in step 4 (`deploy.mjs`). Discord gives the app's ID and public key for the token. Cloudflare gets
the Worker, at https://play.animalbattlestats.com. Discord gets that address and checks it, then the command, the
permissions (View Channels and Send Messages), the description and the picture. A description or a picture you set
yourself stays.

## If something is off

- **The run stops at "Put it live".** The last line says who refused what. "Discord doesn't know this bot token" means:
  press **Reset Token** again and save the new one under the same name.
- **It works, but not in a private channel.** The app can't see that channel, so its board only changes when someone
  presses **Refresh board**. Add Extreme Diff to the channel's members.
- **https://play.animalbattlestats.com/health** says which build answers and which settings it has, never what they are.
- **A new token** ends the play links handed out that day. Pressing **Play** again gives a new one.
- **To stop everything**, delete the Worker `abs-discord` in Cloudflare (this deletes the stored results too) and the
  secret in GitHub. The site is not involved.

## What it keeps

One store holds every server's games: the day, each player's Discord user ID, picks and score, and when their current
fight began. For the board: the server's ID, the name each player uses there, and the channel and message the board is in.
All of it is deleted after 30 days. The privacy page says the same (`#discord`), so change both together.

## Limits

- One person can press 20 buttons a minute and send 60 steps a minute. A day's game is about 16 steps. A board that was
  moved to another channel stays there for ten minutes.
- When the store is full or Cloudflare's free writes for the day are used up, players are told, and nothing saved is lost.
- The free plan's 100,000 Worker requests a day are shared with the site's own Worker (`docs/cloudflare-edge.md`). A
  player uses about 20. Past 1,000 players a day, look at the numbers in Cloudflare.

## Later: inside Discord's own window (an Activity)

The same page can open inside Discord. Until Discord approves the app, only its owner can open it that way.

1. **Discord.** Page **OAuth2**: add the redirect `https://127.0.0.1`, save, then **Reset Secret** and copy it. **Activities >
   URL Mappings**: prefix `/`, target `play.animalbattlestats.com`. **Activities > Settings**: turn on **Enable Activities**, tick
   iOS and Android.
2. **GitHub.** Save the client secret as the secret `DISCORD_CLIENT_SECRET`. Run step 4 again.
3. **After Discord approves the app**, add the variable (not a secret) `DISCORD_ACTIVITY` with the value `on` and run step 4
   again. **Play** then opens the game inside Discord for everyone.

## Working on it

`npm ci` here, then `npm test`. With the site's packages installed too (`npm ci` in the folder above), `CHROMIUM=<path to
chromium> npm run test:phone` plays it on 360-pixel phones. Both use a stand-in for Discord (`test/stand-in.mjs`), written
from Discord's docs. **Nothing here has run against the real Discord yet.** Look at these first when it does: whether the bot
may edit the message its own command posted (if not, the player is told, and **Refresh board** does it), and the address
check in step 4.
