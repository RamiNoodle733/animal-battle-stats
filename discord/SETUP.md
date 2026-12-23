# Extreme Diff in Discord: setup

Steps 1 to 8 give your friends the game today, with no approval from Discord. Steps 9 and 10 are optional: they
open the game inside Discord for you alone, until Discord approves the app.

You need the GitHub repository, a Discord account that manages your server, and a free Cloudflare account.
Keep a private note open for the values you copy. Never put them in the repository.

1. **Your computer, in the repository's folder.** Run `git switch main`, then `git am changes.patch` (use the full
   path to the file), then `git push`. The push hook may stop the first push to raise the version number. If it
   does, run `git push` again.

2. **Discord: https://discord.com/developers/applications?new_application=true.** Name: `Extreme Diff`. Team:
   `Personal`. Press **Create**. On **General Information**, copy **Application ID** and **Public Key** to your note.

3. **Discord, page Bot.** Under **Token**, press **Reset Token** and copy the token to your note. Leave every
   Privileged Gateway Intent off.

4. **Discord, page Installation.** Installation Contexts: tick **Guild Install** only. Install Link: **Discord Provided
   Link**. Default Install Settings, Guild Install: Scopes `applications.commands` and `bot`, Permissions
   `View Channels` and `Send Messages`. Press **Save Changes** and copy the Install Link.

5. **Cloudflare: https://dash.cloudflare.com, page Workers & Pages.** Press **Create application**, then **GitHub**, and
   choose `animal-battle-stats`. Set these, then press **Save and Deploy**:

   | Field | Value |
   |---|---|
   | Worker (project) name | `abs-discord` |
   | Git branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |
   | Root directory | `discord` |

   When it is done, copy the address it shows, like `https://abs-discord.YOURNAME.workers.dev`.

6. **Cloudflare, Worker abs-discord, page Settings.** Under **Variables and Secrets** press **Add**, type **Secret**, three
   times, then press **Deploy**:

   | Variable name | Value from your note |
   |---|---|
   | `DISCORD_APP_ID` | Application ID |
   | `DISCORD_PUBLIC_KEY` | Public Key |
   | `DISCORD_BOT_TOKEN` | the token from step 3 |

7. **Discord, page General Information.** Interactions Endpoint URL: the address from step 5 with `/interactions` on
   the end. Press **Save Changes**. Discord checks the address and the Worker adds the `/extremediff` command at that
   moment. If Discord refuses it, open the address from step 5 with `/health` on the end: it says what is missing.

8. **Your browser.** Open the Install Link from step 4, choose **Add to server**, pick your server, press **Authorize**.
   In a channel, type `/extremediff` and press **Play**. Finish the seven fights and press **Send to the channel**.
   Your friends press **Play** on the same message. **They can start now.**

9. **Discord, three pages (optional, for you alone until approval).**
   **OAuth2**: add the redirect `https://127.0.0.1`, press **Save Changes**, then **Reset Secret** and copy the Client
   Secret. **Activities > URL Mappings**: prefix `/`, target the address from step 5 without `https://`, save.
   **Activities > Settings**: turn on **Enable Activities**, tick iOS and Android, save.

10. **Cloudflare, Worker abs-discord, page Settings.** Under **Variables and Secrets** add the secret
    `DISCORD_CLIENT_SECRET` with the value from step 9 and press **Deploy**. In your server, open the App Launcher and
    start Extreme Diff. After Discord approves the app, and not before, add one more secret here: `ACTIVITY` with the
    value `on`. The Play button then opens the game inside Discord for everyone.

## If something is off

- **A private channel's board only changes when someone presses Refresh board.** The app can't see that channel. Add
  Extreme Diff to the channel's members.
- **A new bot token** (step 3) must also be changed in step 6. Links already handed out that day stop working, and
  pressing Play again gives a new one.
- **To stop everything**, delete the Worker `abs-discord` in Cloudflare. That deletes the stored results too. The site
  is not involved.

## Working on it

`npm ci` here, then `npm test`. With the site's packages installed too (`npm ci` in the folder above), `CHROMIUM=<path to
chromium> npm run test:phone` plays it on 360-pixel phones. Both use a stand-in for Discord (test/stand-in.mjs), never
the real one.
