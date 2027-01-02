# Our own counter

How often each game was started and finished today, without waiting for Google Analytics, which shows the same hours later and never hears
from browsers that block it. It counts what happened and never who: no name, no address, no id.

| File | What it is |
|---|---|
| `astro/src/lib/counted.mjs` | The names that are counted. A round that isn't the day's own one has a name of its own, with `_more` |
| `astro/src/scripts/analytics.js` | `measure()` says the name to `/api/tally` whenever it tells Google Analytics (only on the live site, never in an automated browser). It may arrive up to a minute and a half later, together with others (`docs/cloudflare-edge.md`) |
| `edge/tally.mjs` | The counter: one small table, `hour, what, n`, in a Durable Object |
| `edge/party.mjs`, `edge/party.wrangler.jsonc` | The Cloudflare Worker it lives in (`abs-party`). The site's Worker passes `/api/tally` on to it |
| `test/tally.test.js` | Its rules, without Cloudflare (part of `npm test`) |

Read it: `curl https://animalbattlestats.com/api/tally`. `days` has the last two weeks, `hours` today by the hour, both in Chicago's time.
All `vip_*` counts, including paid plans, are only in the answer to whoever sends the stream's key, `Authorization: Bearer <key>`. Its sha256 stands in
`data/own-rounds.json`.

The five Japanese steps below are public. Each counts once per device per game day across both roads, even in a crowded hour.
The browser and the counter never sample them. The steps carry no player, answer, price or payment details.

    ja_ans_seen                              this round's answers button entered the viewport
    ja_ans_free                              the device used its one free immediate look
    ja_ans_lock                              the window showed one full row and locked the rest
    ja_vip_tap                               the gold link to /ja/vip?back=answers was tapped
    ja_vip_open                              /ja/vip opened, including other ways into the shop

    vs_band                                  taps into Extreme Diff from the matchup band, once per page view
    many_fight                               first How many fight in a visit
    many_enough                              first exact winning count found in a visit
    call_streak_3, call_streak_5, call_streak_10    guests and players reaching each run of right calls, once each per page view
    puzzle_start 23, puzzle_finish 19        Extreme Diff, today's seven fights
    home_type                                First focus on the home page's animal field per visit in this tab
    home_fight                               First daily fight started with an animal from that field
    xd_send                                  Each tap on Send for a highlighted animal in Extreme Diff
    xd_panic                                 Each tap on Panic! with no animal typed; a random one goes in
    held_seen, held_free_seen                Saw a named or unclaimed monthly animal plate
    held_tap                                 Followed a plate to a player or to Extreme Diff
    held_took, held_guest                    Saw a confirmed takeover or a guest's account offer
    held_bell, held_list                     Opened a loss notice or saw the monthly table
    take_open, take_start                    Opened or began a round for one wanted animal's name
    take_found, take_missed                  Won its fight closely enough, or finished without that
    take_again, take_back                    Looked for it again, or tapped "Take it back" after a loss
    take_dare, take_dare_open                Sent a friend the dare to take an animal, or came through one
    home_take_seen, home_take_tap            The animal the home page offers to somebody who has played: at least half of it in view, and a tap on it
                                             (each of these seventeen steps counts once per page, with no names or picks)
    bears_seen                               First view of the five bears above Play
    animal_kept                              First new animal won by hand
    bear_first, bear_second, bear_all         First, second and fifth bear won
    near_miss_seen                           Score showed a win with 16 to 25 HP left
    chase_seen, chase_start, chase_won        Saw the first-fight clue, started it, won the missing animal
                                               (each of these nine steps counts once per visit)
    friend_open, friend_finish               a friend’s score link opened and today’s seven fights finished there, once each per page view
    sent_rare-spawn …                        a link sent or copied on that page, for every page in `LINKED` (counted.mjs). `extreme-diff` has the scores of
                                             /score and /beat, `league` the leagues of both games, `round` the rounds people make
    got_rare-spawn …                         a visit that began with such a link: a score to beat, a list, a party, a challenge. `round` also has the
                                             links we give out ourselves (/live). Whoever opens their own link counts too
    got_rare-spawn_play …                    a game started in that visit, on whatever page
    ton_start, ton_finish, ton_more          One Ton daily runs and taps on One more run
    ton_extra_start, ton_extra_finish        One Ton extra runs, including shared practice runs
    ton_friend_start, ton_join               Opened a friend's challenge, joined from the table
    puzzle_more_start …                      its extra rounds
    today_waiting                            a guest with points saw the three shop items on Today, once per page view
    today_thing                              a guest tapped a frame or card on Today
    record_seen                              lifetime stats came into view, once per profile page view
    record_keep                              a guest tapped to keep stats with a name and password
    rare_start, rare_finish                  Rare Spawn, today's seven questions
    rare_more_start, rare_more_finish        Rare Spawn without a limit
    rare_untimed                             first round started with No timer in Rare Spawn Unlimited, once per page view
    rare_animals_open                        Rare animals opened, once per page view
    rare_animals_try                         first animal scored on Rare animals, once per page view
    rare_animals_play                        taps on the Rare Spawn button on Rare animals
    common_start, common_finish              Common Spawn, first answer and final score of a three-board round
    common_chat_start, common_chat_finish    Common Spawn for a chat, rounds begun and rounds finished with a scorer
    common_chat_room                         a phone room opened for Common Spawn
    share                                    send a result to a friend, including Common Spawn
    mystery_start, mystery_finish            Mystery Fighter, today's animal
    size_start, size_finish                  Wrong Size, first answer and final score of five animals
    share                                    a share, including a Wrong Size picture or friend link
    guess_open, guess_locked, guess_play    Direct guess screen once per page view, a guess locked there, then a tap to play today's fights
    next_seen, next_locked                  Next close-up half in view once a day, then a guess locked in on either screen
    home_seen, home_tap                     Half the Android home screen button in view once per page, then a tap
    home_add, home_no                       The browser's install dialog was accepted or dismissed
    home_open                               Extreme Diff opened with from=home, once per page
    remind_seen, remind_tap                 Half the reminder button or calendar link in view once per page, then taps on either
    remind_on, remind_no                    Notification permission granted and address saved, or permission denied
    remind_add, remind_off                  Calendar entry opened, reminder turned off
    remind_new_seen, remind_new_tap         First account reminder half in view once, then taps on it
    remind_new_on, remind_new_no, remind_new_add    Saved, denied or calendar opened there, in place of the usual counts
    next_remind                             A reminder turned on or a calendar tapped from that close-up
    next_open, next_right, next_wrong       A guess revealed and its result, once per guess
    week_seen                               weekly place in view after a round, once per page view
    home_row_feral, home_row_savannah, home_row_pixel   a tap on that game in the home page's row of other Roblox games
    week_home_seen, week_home_tap           the weekly link that stood on the home page where home_take_* is now. Only pages opened before still send them
    week_play_seen                          today's fights offered above the weekly ranking, in view once per page view
    week_play                               tap to play today's fights above or below the ranking
    week_more                               One more round tapped in the weekly place
    week_take                               guest starts signup from the weekly place, including Another name
    table_seen                              own place above the weekly ranking in view, once per page view
    table_play                              tap in that place to play or to go on
    table_take, table_join                  guest starts signup there, including Another name, and the account made from it
    week_join                               account made from that place
    daily_back                              Opened Extreme Diff after finishing yesterday here, once per device and local day
    zoom_start, zoom_finish                  Way Too Close, a round of five photos
    zoo_open_potter_park, zoo_guess_potter_park   first real visit and first guess per device at this zoo
    zoo_done_potter_park, zoo_send_potter_park, zoo_on_potter_park   finish, successful share or copy, daily game link, once per local day
    beat_start, beat_finish                  Could you beat it?
    rare_live                                "Play it live with friends" on Rare Spawn's last screen
    signup_seen                             since December 28, 2026, once per guest page after 1.5 seconds
                                            visible in total or the first touch, scroll or keystroke, whichever comes first
    signup_begun                            first input on signup
    card_pick                               guest picks a first card on /collection, once per page view
    card_join                                a picked first card landed in a new collection, whichever way the account was made
    signup_google, signup_roblox             taps on the signup page
    offer_seen, offer_name, offer_login      game offer shown, name form opened, log in tapped
    offer_google, offer_roblox               provider taps inside the game offer
    own_open, own_made                       opened the maker, created a link
    own_play, own_finish                     started or completed a shared round
    own_make_again                           tapped Make your own round at the end
    own_today                                tapped Play today's 7 at the end
    came_feral                              visit started on the FERAL tier list or an animal page, once per device and local day
    came_feral_animal                       of those visits, started on an animal page (no animal name)
    came_feral_play                         first game start, shared round (own_play) or matchup fight (matchup_play) in that visit
    came_feral_rate                         first animal rated in that visit
    came_feral_fight                        first tier list fight started in that visit, 1v1 or pack
    fight_feral                             each press that starts a 1v1 with FERAL’s numbers
    fight_feral_send                        each tap on Send this fight, even if sharing is canceled
    fight_feral_pack                        each pack fight that starts (Send 5 Wolves, or a pack from a link). `fight_feral` counts the 1v1s only
    day_feral_start, day_feral_finish        start the seven fights, then answer the seventh or run out of time
    day_feral_send, day_feral_join           tap Send it or choose a way to join on the score screen
    codes_pixel_copy, codes_savannah_copy   a code of that game copied, once per visit
    came_savannah_fight                     first fight started in a visit that began on Savannah Life
    came_100men                             visit from animalbattlestats.com/100men, the address on a live round’s screen, once per device and local day
    came_100men_play                        first game or fight started in that visit
    fight_savannah                          each press that starts a Savannah Life 1v1
    fight_savannah_send                     each tap on Send this fight on Savannah Life
    fight_savannah_pack                     each pack fight that starts there
    day_savannah_start, day_savannah_finish, day_savannah_send, day_savannah_join   the same four for its seven daily fights
    tier_feral_people                       first rating on this game’s list, once per device
    tier_feral_cheetah_b                    one B for Cheetah, once per device and animal across all six tiers
    sign_up                                  one per accepted browser signal after signup
    quick_made                               a new one tap account, also in sign_up
    quick_password                           first password or linked sign-in
    quick_back                               first counted finish on a later local game day
    quick_kept                               first of quick_password and quick_back, once
    guest_limit                              guest reached the daily extra-round limit
    dare_seen, dare_send                     half the dare row in view, share or copy completed
    dare_finish                              a friend finished with at least five answers
    dare_rounds                              a free account received its first three extra rounds that day
    review_seen, review_open                 half the review button in view, then a tap
    review_free, review_full                 free review claimed, personal review displayed (including reopens)
    review_demo, review_demo_swap            sample opened, sample swap shown
    review_swap                              a swap shown on a player's own round
    review_offer_seen, review_offer          half the locked review's VIP link in view, then a tap
    review_vip_seen                          half the first plan in view after following that link
    career_open, career_offer                personal picks opened, VIP link tapped from that record
    extra_slot_1 to extra_slot_5             new limited-account starts by slot, excluding retries
    limit_typed                              first input in the form at that limit, once per wall
    limit_join                               new account made in that form (also sign_up)
    trial_seen                               free days notice in view after a round, once per page (VIP on)
    trial_tap                                tap on the notice's forever link (VIP on)
    lion_start, lion_finish, lion_open       Don't Wake the Lion: phones that began and ended a game, parties opened
    party_start, party_people, party_new …   counted by the parties themselves (docs/party.md)
    roblox_top, roblox_menu, roblox_home     ways to /roblox-games: the top bar, the menu, the home page's tile
    roblox_page_filthy …                     taps that open one of our open Roblox games, by place (page, home, games, round, tiers) and game
    roblox_page_extreme_diff                 Extreme Diff on /roblox-games, only when open
    roblox_home_extreme_diff                 the home row
    roblox_games_extreme_diff                the /games row
    roblox_tiers_extreme_diff                a Roblox animal tier list
    roblox_round_extreme_diff                under a finished round
    roblox_seen_extreme_diff                 its card came into view under a finished round
    roblox_seen_filthy …                     the card under a finished round was on somebody's screen
    roblox_animals                           taps that open one of the two older animal games

Shared round steps count once per device per Chicago day. Each signup and offer step counts once per page view. No field values go to the counter.

The first three dare steps count once per device per local day, or once per page without storage.
Only the server counts dare_rounds, once per recipient per recipient day. All four need VIP on and are never sampled.

When an English game search stays put for 1.5 seconds, we count animals in our book that are missing from the roster.
Only the book's own name key goes to the counter, never the typed text or unknown words. The Worker checks the book again.
Each animal counts once per device per local day, up to 20 animals, or just on this page if storage is blocked.
`GET /api/tally?missed` shows the 200 highest exact totals across all days. These names stay out of the regular report.

`ja_km0` to `ja_km13` say how far a finished round of the Japanese road game got, in steps of 50 km, with the timer on. `node
scripts/build-ja-km.mjs` adds them up into `data/ja-km.json`, and from a thousand rounds on the end of a round says "上位10%". `ja_missing` is a
tap on "「…」がいない！", the reply under our film on X with the name of an animal we don't have. `ja_offer` is the nearest animal offered for a
name we don't know, `ja_offer_take` the tap that takes it. `ja_key` counts opening an earlier day's answers and `ja_back` starting today's
round after finishing one of the previous seven on this device. Each counts once per device per game day, with the same sampling as `ja_offer`.

On the Japanese daily result, `ja_talk_seen` counts the first time the comments enter the screen and `ja_talk_tap` the first focus in
the field, once per panel. Both use the game's usual sample. `ja_talk_line` is a tap on the one comment under the buttons and
`ja_talk_line_post` a comment sent after such a tap in the same tab, both counted one by one. The server sends `ja_talk_post` once per successful insert, without sampling,
even if the player closes the page. No comment text or account details go to the counter. The public Community count excludes hidden and deleted posts.

`GET /api/tally?beat` has the eleven sums of `ja_beat_p0` to `ja_beat_p100` across all days, as `{"days":{"all":{…}}}`, and nothing else. The
Japanese game comes with them in `data/ja-beat.json` (`node scripts/build-ja-beat-counts.mjs`), so no guest asks for them.

The same aggregate answers `GET /api/tally?beat=ar` for `ar_beat_p0` through `ar_beat_p100` without another storage row. Run `node scripts/build-ja-beat-counts.mjs ar` to write `data/ar-beat.json` after 1,000 counted rounds. Until then the Arabic page names Japan as the comparison group and omits the comparison from shared posts.

On `/ja/rare-spawn` browsers with `abs:lot < 0.1`, including accounts, append `said_<day>_<name|…|name>` to a fresh timed daily finish.
Seven book names only, blanks for skips or unsupported names, `~` for spaces. No multiplier, typed text or Google event. The separate
`said` row is saved every ten rounds or on the first answer after 15 seconds. Today and yesterday may add rounds in Japan, but only
finished days can be read at `GET /api/tally?said=<day>` (day 0 is December 22, 2026). Run `node scripts/ja-said.mjs 11 [--from file.json]`
to judge them again and save `.cache/ja-said-11.json`. Shares use each question's accepted answers. A post needs 100 sampled rounds.
While the counter takes nothing (Cloudflare's share of the day is used up), the rounds waiting on our own server can be read there in the same form,
also only once that day is over in Japan: `https://animal-battle-stats.onrender.com/api/tally?said=<day>`. A restart of that server loses them, so
`node scripts/keep-counts.mjs <file.json>` (with `ABS_STREAM_KEY`) takes a copy every five minutes and puts it back after a restart.

The same browsers add up to three distinct unknown names to each Japanese daily or extra finish, newest first as `gap_<word>`, only in katakana with an animal ending, counted once per round in a separate row of up to 2,000 names per day in Japan.
Only the stream key opens `GET /api/tally?gaps=<day>` including today, and `node scripts/ja-gaps.mjs [day]` uses `ABS_STREAM_KEY` to list the most missed names still outside the book first.

**What a reading costs.** Cloudflare counts every row that is looked at, 5 million a day for everything we have there, and above that no room
starts until midnight UTC ([limits](https://developers.cloudflare.com/durable-objects/platform/pricing/)). The table grows by about 650 rows a
day, so the running hour stays in the object’s memory and every hour before it is added up once, in one row of its own (`finished`). `counts`
keeps every hour for good. If `finished` is missing, the next reading makes it again from `counts`. A page for everybody still never asks for
the whole report: it gets an address of its own, like the three above.

Replace `feral` with `savannah`, `pixel` or another game code from `data/roblox-animal-games.json`. A visit starts on the first page
in the tab’s session with no referrer from our site. Only the game code and step marks stay in the browser. Rated animal slugs stay
on the device, skips last one page. With storage blocked a rating can only be remembered for this page.

`GET /api/tally?tiers=feral` returns all-time totals as `{"people":3,"animals":{"cheetah":[0,2,1,0,0,0]}}`.
The six slots are `s, a, b, c, d, f` in order. Missing animals have no votes. Only the Worker checks the roster.
The daily and hourly report includes `tier_feral_people` and leaves out individual animals.

Most games count rounds. The zoo examples keep their own marks on the device. Replace `potter_park` above with
`sedgwick_county`, `milwaukee_county`, `brevard`, `hogle`, `akron`, `franklin_park`, `blank_park`, `fort_wayne` or `tulsa`.
An open needs an interaction or five visible seconds. Visiting any example with `#us` excludes the device across all ten.
Automated browsers and devices that cannot store marks send nothing. Only the event name goes to the counter.

## Roblox animal cards

For FERAL, open All animals and read Overview and Combat for every grown animal.
For Savannah Life, choose each animal and set the Growth slider to 100%. Read the stats there.
Record sprint speed, swimming and fast flight where shown. Omit special damage for N/A.
Attack speed isn’t shown, so leave it out. Both animals hit equally often in the comparison.
Its prices come from the table on its makers’ own site, `table` in `data/game-numbers.json`. Compare the whole table
with our numbers and put the day into `checked`. Its speeds are 36/35 of what the game shows.
For Pixel Savannah, open Choose your animal with MALE selected: every card shows a grown male without elder levels. Read
health, armor (`plates`), speed, damage, stamina, minutes to grow up, bones and the special attack. Armor N leaves
100/(100+N) of every hit: the damage numbers over bitten animals in four videos fit that (an Elephant’s 90 on an Elephant
with 50 shows 60). After an update, look at such a hit again and read its update log: that’s where it says how many
smaller animals one bite hits (`reach`), and when that changed (`reach` in `data/roblox-animal-games.json`). An animal that isn’t one of ours gets `"photo": false`: it fights on that page and is in no daily fight.
Its picture, a real one with a credit, goes into `data/guest-animals.json`. Without one the page says “No photo yet”.
It never gets another animal’s picture.
Read each card twice independently and compare every field. Recheck any mismatch in the game.
Keep the card name under the real animal’s slug in `data/game-numbers.json`, with class rules,
prices (0 for a starter), health letter cutoffs and any substitute photo in `photoOf`.
Describe abilities in our own words. Match the slugs and count in `data/roblox-animal-games.json`.
Record the reading date in `read` and the Roblox update timestamp in `updated`. If only a newcomer’s card was read, the date goes
into that card’s own `read`, and the page says so.
Run `node scripts/roblox-animal-games.mjs` daily. If it says CHANGED, read all cards twice again.
Run `node --test test/game-fight.test.js` before releasing.

A new animal: its slug in `animals` and `added` and `listed` one higher (`data/roblox-animal-games.json`), its card in
`data/game-numbers.json`, then `node scripts/build-game-days.mjs savannah --keep open`. The tiers, the packs, the questions and
the number of animals on every page follow. GitHub deploys the counter again by itself, because its roster changed.

`codes` holds what we typed into the game ourselves and on which day: `works`, and in `gone` what the game itself calls expired.
A code named after a holiday goes into neither. The page says that they’re left out, and never which.
With `start`, what its tutorial gives, the page also says what they buy. `rewards` is a week of its daily rewards and the day we read them.
`group` is what its makers’ Roblox group gives, by the game’s own page. Either of the two makes the question how to get its money fast.

## Try it here

    npx --yes wrangler@4.172.1 dev --config edge/party.wrangler.jsonc --port 8798
    curl -X POST -d rare_start http://127.0.0.1:8798/api/tally
    curl -X POST -d 'rare_start rare_finish' http://127.0.0.1:8798/api/tally      # several at once, up to 24
    curl http://127.0.0.1:8798/api/tally

## What it costs

Nothing, on Cloudflare's free plan. Each event kept costs one row write out of 100,000 a day shared by the site and the
rooms. When the running hourly sum reaches 500, most steps such as `share` become estimates. Each has a 1 in 10 chance
of adding ten. Each accepted `sign_up` or `quick_made` signal still adds one to its own counter.
A browser can miss a signal or send one twice. One Tap is part of sign-ups, so never add those totals together.
Owner Events records sign-ups separately on the server.
Ratings, player totals and the `came_`, `fight_`, `day_`, `codes_`, `sent_` and `got_` steps always count exactly, as do shared rounds, team picks and completed purchases.

## How many requests we use

The free plan takes 100,000 requests a day for all our Workers together. Its day begins at midnight UTC, and above it the API answers 429
while the pages stay up. So the site's Worker (`edge/worker.mjs`) counts what it takes, by what was asked, and tells the counter whenever it has
twenty (`X-Taken: me=12&together=8`, which nobody else can send; from one Worker to the other it costs nothing). It stands here as
`asked_2027-01-02` and `asked_2027-01-02_together`, by the UTC day, in the days and hours of the counter's own calendar: a day's total is the sum
of that name over two days of ours. Neither these nor the lines of somebody who speaks for twenty make an hour a busy one. A copy of the Worker that Cloudflare puts to sleep takes up to twenty requests with it, so the real number is a
little higher. The pictures' Worker isn't in it.

What isn't the Worker's doesn't have to wake it. On the Japanese and Arabic pages `quiet-guest.js` asks our own server at its own address
(`SERVER` in `data/quiet-guests.mjs`): everything from a guest, and from an account whatever carries its token. The cookie is never seen there,
so who somebody is, signing up, logging in and out still go through the Worker. A network that lets nobody through to that address gets everything
the usual way, from the first failure on. Our server only says which country such a call came from, not the city.

The counts of those pages go the same way. `server/tally-relay.js` adds equal messages up, each in its own hour, and sends them on once a minute in
one request, with the secret the Worker and our server share. The counter adds every name once for each hour, so a crowd costs a few rows a minute.
While the day's share is used up they wait on our server and go on after midnight UTC, into the hours they belong to. `GET /api/tally` at our
server's own address says what waits right now, by UTC hour. A restart of our server while they wait loses them, so read them before a release that moves it.

## Quiet guests

On `/ja/most-mid`, one in twenty speaks for twenty for `came_ja_mid` (outside arrivals), `ja_mid_start` (first choice) and `ja_mid_more` (each further choice).
Opening a linked certificate is a view, not a choice. The two share buttons count individually as `share` with tongue `ja`.

On `/ja/one-ton`, one device in twenty sends `came_ja_ton*20` on the first outside entry of the day, `ja_ton_start*20` on the first accepted animal of each run and `ja_ton_finish*20` on its last. Reopening a saved run counts neither step again. Shares count individually. No picks or saved results leave the device.

On the Japanese pages and `/ar/could-you-beat-it` a guest asks our server nothing: `astro/src/scripts/quiet-guest.js` answers `me`, `providers` and the suggested
name in the browser. Cloudflare's free plan has 100,000 requests a day for everything we have, and one film can bring sixty guests a minute.

On the Arabic page one guest in ten reports `came_ar_beat`, `ar_beat_start`, `ar_beat_finish` and a score bucket such as `ar_beat_p40`, each weighted by ten. Both share buttons send `share` with `tongue=ar` and `content_type=ar_beat` individually.

The Korean page (`/ko/could-you-beat-it`) works the same way with `ko` in the names: `came_ko_beat`, `ko_beat_…`, `ko_hand_…`, `?beat=ko` and `?hands=ko`. The languages of this quiz stand in `astro/src/lib/beat-editions.mjs`; what every page loads (`lib/counted.mjs`, `together.js`, `game-record.mjs`) has them written out, and a test compares the two.

On the pages named in `data/quiet-guests.mjs` (`SPEAKS_FOR`) one player in twenty is counted (one in ten on the smaller games and on the list of them, `/ja`), with an account or without, drawn once for each browser. That player sends
`came_ja_rare*20`, `rare_start_ja*20`, `rare_finish_ja*20`, `ja_km3*20` and `offer_seen*20` (`ja_beat_start*10`, `ja_beat_p40*10` and so on in 勝てる気がする。) and the counter adds twenty or ten. Their visit, their signs of still being
here and their leaving go to the events list as one visitor, so that list and "online now" show a twentieth of those guests. Other steps
such as `share` and `sign_up` are sent individually. The busy-hour rule above still applies at the counter. The separate `said` sample is
one browser in ten. A guest drawn for that one alone makes a single request, at the end of the round. On these pages everybody says only once a page that they are here, so "online now" forgets them after two minutes. To count everybody again, or one in fifty, change the number in `data/quiet-guests.mjs`.

An account costs one request a visit there, however many rounds it plays: who it is, together with its visit. The day's round (at once, the ranking
needs it) and everything else go straight to our own server. Its rounds for the record wait three minutes or until the page is left (`syncLater` in `game-record.mjs`), and what
nobody waits for goes out with the next question or on leaving (`together.js`). Whatever doesn't make it stays on the device and goes up with
the next page.

## When the day's requests are used up

Cloudflare then answers everything that needs the Worker with 429 until midnight UTC, and the pages stay up. A round plays to its end and waits
on the device, and a player who was signed in here last time reads "Profile" and not "Log in" (`perhaps` in `site.js`). Signing up, logging in,
the day's ranking and the record go on: `together.js` asks our own server at its own address from the first 429 on, and the new account's key stays
in the browser until the Worker answers again. Google and Roblox send people back through Cloudflare, so our server leaves them out of its answer
about the ways in (`through` in `server/tally-relay.js`), and a name is all anybody needs. If our server doesn't answer either, signing up says until
when it's paused (`join-form.js`). `scripts/quiet-guest.test.js` plays all of that. Short addresses and /compare are answered by Cloudflare itself
(`docs/cloudflare-edge.md`), so a link in a video never fails for this reason.

A release gets out in that state too: the check of the pictures and the check of the Worker know the answer and say what they couldn't look at.

January 1, 2027, 11:31 PM was the first time. Our own count (`asked_<UTC date>`) had begun at 10:12 PM and stood at 17,383, so about 82,600
requests had gone by before it: 330 a minute from 6 PM on, and 220 a minute after most guests were quiet. For a whole day 69 a minute fit.
