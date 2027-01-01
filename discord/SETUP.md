# Animal Battle Stats in Discord

Add the app to your own account to settle a fight in a server, direct message or group chat.
Try **/feral** with **tiger** and **lion**. Pick from the suggestions or type a name.
**/savannahlife** and **/pixelsavannah** work the same way. Set **how_many** to send up to 50 of the first animal.
**/1v1** compares two real animals on neutral ground. Discord makes the reply private where a server
disallows public replies from external apps. Anyone who sees a fight can add the app from its second button.

Add the app to a server to play **/extremediff** there too. Everyone gets the same seven daily fights.
Press **Play** to join. The scores stay together in one message.

Without a saved bot token, a release skips the app.

## Turning it on

1. **Make the app.** Open https://discord.com/developers/applications?new_application=true, name it `Animal Battle Stats` and
   press **Create**.
2. **Copy its token.** On the page **Bot**, press **Reset Token**, then **Copy**. Leave everything else as it is.
3. **Paste it, once.** Open https://github.com/RamiNoodle733/animal-battle-stats/settings/secrets/actions/new. Name:
   `DISCORD_BOT_TOKEN`. Secret: paste. Press **Add secret**. The token goes nowhere else: whoever has it controls the bot.
4. **Start it.** The next release does this by itself. To do it right away:
   `gh workflow run abs-render-deploy.yml --ref claude/abs-render-host -f only_discord=true`.
   The run's summary shows the install link.
5. **Add it.** Open https://play.animalbattlestats.com/add and choose **Add to My Apps** or **Add to Server**.
   Press **Authorize**. Try `/feral` in a chat.
6. Once the app answers in Discord, run `gh variable set ABS_DISCORD --body on --repo RamiNoodle733/animal-battle-stats`.
   The next release shows the button on all three game pages. Run it with `--body off` to hide it on the next release.

Everything else happens in step 4 (`deploy.mjs`). Discord gives the app's ID and public key for the token. Cloudflare gets
the Worker at https://play.animalbattlestats.com. Discord checks the address and enables both installation options.
An account install only needs commands. A server install also needs the bot with View Channels and Send Messages for
the board. Setup replaces the app's global commands with all five in one request. It fills in a missing picture and
description and keeps any you chose yourself. The app name comes from step 1.

## If something is off

- **The run stops at "Put it live".** The last line says who refused what. "Discord doesn't know this bot token" means:
  press **Reset Token** again and save the new one under the same name.
- **It works, but not in a private channel.** The app can't see that channel, so its board only changes when someone
  presses **Refresh board**. Add Animal Battle Stats to the channel's members.
- **https://play.animalbattlestats.com/health** shows the build, which settings are present and command totals for
  today and the previous six UTC dates. A missing store gives `counts: null`.
- **A new token** ends the play links handed out that day. Pressing **Play** again gives a new one.
- **To stop everything**, delete the Worker `abs-discord` in Cloudflare (this deletes the stored results too) and the
  secret in GitHub. The site is not involved.

## What it keeps

The four fight commands save only a count per command per UTC day. Nothing identifies the player, server or animals.
Each accepted command counts once, including a request to clarify a name. Suggestions and button presses don't count.
The oldest totals are cleared after seven days. If the store can't record a use, the fight still works.

Extreme Diff also keeps the day, each player's Discord user ID, picks and score, and when their current
fight began. For the board: the server's ID, the name each player uses there, and the channel and message the board is in.
All of it is deleted after 30 days. The privacy page says the same (`#discord`), so change both together.

## Limits

- Each person gets 20 commands or button presses, 120 suggestion requests and 60 game steps per minute.
  A day's game is about 16 steps. A board that was
  moved to another channel stays there for ten minutes.
- When the store is full or Cloudflare's free writes for the day are used up, Extreme Diff players are told, and nothing saved is lost.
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

`npm ci` here, then `npm test`. Both suites share local ports and run one at a time. Run `npx wrangler deploy --dry-run`
to check the packed size without deploying. With the site's packages installed too (`npm ci` in the folder above), `CHROMIUM=<path to
chromium> npm run test:phone` plays it on 360-pixel phones. Both use a stand-in for Discord (`test/stand-in.mjs`), written
from Discord's docs. **Nothing here has run against the real Discord yet.** Look at these first when it does: whether the bot
may edit the message its own command posted (if not, the player is told, and **Refresh board** does it), and the address
check in step 4.
