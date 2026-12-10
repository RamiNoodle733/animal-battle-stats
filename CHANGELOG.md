# Changelog

## 4.32.0 — 2026-12-10

- **Unarmed people count for less in a group.** Twenty men beat a gorilla 77% of the time, and a hundred men won 98%. A crowd of people now counts for much less than its numbers, because people have no claws, teeth or horns and only a few can reach one animal at once. Twenty men now lose to a gorilla (26%), a hundred are narrow favourites (64%), and it takes about sixty to be even. The "Human vs" pages say how many men it takes, and those numbers rise with it: about 125 for a lion or a grizzly bear, 6 for a wolf. One-on-one results and groups of animals are unchanged.
- **The Ladybug joins the roster**, which makes 347 animals. It is the seven-spot ladybird: 40 milligrams, attack 3 and defense 7, with a bitter fluid it bleeds from its leg joints and warning colours as its special. It ranks 342nd. A Discord member asked for it.
- **World Stats shows its activity chart without the wait.** The chart's numbers took about 13 seconds to arrive, and the panel said "Loading activity" until they did. The server now keeps the answer in memory, refreshes it in the background, and builds it once when it starts.
- No matchup page changes its address, and 5 new matchup pages appear.
- The reasons and the before and after numbers for the group change are in `docs/ACCURACY_PASS_2026-12.md`.

## 4.31.0 — 2026-12-10

- **The Komodo dragon fights at 70 kg.** Its page used 85 kg, the middle of a record book's range. Field work in Komodo National Park gives about 70 kg for a male, and the Smithsonian gives the same for a typical wild dragon. Its attack is now 61 and its defense 43, and it moved from rank 71 to 74. A leopard is now a slight favourite against it (56%).
- **A bull moose no longer edges out a lion or a grizzly bear.** Its attack is 66, not 69. Field studies in Alaska and Sweden show bears killing adult moose, so the two predators now sit just ahead (52% each) and the fight stays close. The moose moved from rank 50 to 57.
- **The colossal squid was checked and stays as it is.** What is published describes a slow ambush animal, so its narrow losses to a bull shark and a bottlenose dolphin stand.
- No matchup page changes its address, and 14 new matchup pages appear.
- These changes come from a check of well-known matchups against published sources (2026-12-10). The sources are in `docs/ACCURACY_PASS_2026-12.md`.
- Behind the scenes: the deploy now waits until the Cloudflare copy serves the new build before it checks it. The first upload was checked seconds too early.

## 4.30.0 — 2026-12-10

- **The site can be served from Cloudflare.** Pages, pictures and scripts can now be delivered by a Cloudflare Worker, while sign-in, votes, comments and every other API call stay on the Render backend. This release adds the code and the deploy step only. The Worker goes to its own test address once the Cloudflare secrets are set, and visitors keep getting the site from Render until the domain is attached to the Worker. Setup, checks and the way back are in `docs/cloudflare-edge.md`.
- **The backend can trust Cloudflare about who the visitor is.** With `ABS_EDGE_SECRET` set, a request that carries the same secret may state the visitor's address, country, region and city. Those headers are dropped from every other request.
- When the site is served from Cloudflare, video and sound files are redirected to the picture host, because Cloudflare's static files cannot answer partial requests.

## 4.29.0 — 2026-12-10

- **Animal pages show the date of their research again.** Every deploy stamped all 346 animal pages with the deploy day as their research date, and the sitemap with it. Pages now show the date stored with their research (most are 2026-09-27 or 2026-09-28), and a sitemap date moves only when its page changes.
- **One address for the animal list.** `/rankings` and `/stats` show the same table. `/rankings` now names `/stats` as its canonical address and is no longer listed in the sitemap. The ten category rankings are unchanged.
- **Matchup pages show how each animal fights without a tap.** "How the X fights" and the links to each animal's other matchups sat inside the Verdict tab, which is hidden until it is opened. They now sit under the fight screen. The verdict itself stays hidden until the fight.
- **The Versus page lists every matchup.** All 1,647 matchup pages are listed under the simulator, each one under both of its animals, A to Z.
- These changes come from a check of how search engines read the site (2026-12-10).

## 4.28.0 — 2026-12-10

- **59 animals have a corrected Lifestyle line.** A fact check against published sources found animals listed as social that live alone, and night animals that were not marked nocturnal. The black bear, the bobcat, the koala and 41 more now read "Mostly solitary". The barn owl, the great horned owl, the kiwi, the hedgehog and 28 more now read "nocturnal", and the okapi no longer does. The social and nocturnal search filters follow.
- **The anglerfish fights at the size of the fish on its page.** Its page describes Krøyer's deep-sea anglerfish, a 77 cm fish, but its weight was still the 50 g of the small species the page used to describe, so it lost almost every fight. It now weighs an estimated 5.5 kg, its attack and defense are the researched values again, and it moved from rank 336 to 289 and from F tier to D tier. Its battle card and its matchup pages follow, and the 47 animals between those ranks each move down one place. Six matchup pages are new, four of them the anglerfish against its new neighbours, and every matchup page that existed keeps its address.
- **Habitat lines.** 25 animals had "Varied" as their habitat and now have a real one. Four were wrong: the giant Pacific octopus was on coral reefs, the Bornean orangutan also on Sumatra, the South American tapir also in Asia and the army ant also in savannas. Search and the related-animals lists use these lines.
- **Diet lists and notes in the data.** 30 diet lists, 19 environment labels and 4 strength notes in the API data were placeholders or wrong. The mantis shrimp's punch, for one, is very fast but not supersonic.
- **A link that could leave the site.** An address that starts with two slashes, such as `//example.org/`, was answered with a redirect that a browser reads as another site. It now stays on this site.
- Every correction is listed with its reason and its source in `data/fact-corrections.json`. The flags that were checked and left as they are, with the reasons, are in `docs/ACCURACY_PASS_2026-12.md`.

## 4.27.0 — 2026-12-10

- **The Discord and Slack activity feed is removed.** Site events (page views, sign-ups, votes, comments, chat, tournaments) are no longer posted to Discord or Slack. Every event is still stored and listed under Community → Events as before, and nothing already stored was changed or deleted.
- **Less work for each event.** Each event used to add three database steps and one outgoing post for each of the two feeds. Recording one is now the stored event alone.
- **Events page.** The Discord delivery filter, the Discord status on each event, the retry button, the Discord column in the CSV export and the "Posted to Discord" settings went with the feed.
- **Privacy policy and terms.** Discord and Slack are no longer listed as services that get site events. A note says the feed ran until December 2026 and that its old messages are still there. The hosting lines name the current hosts.
- **The daily job** that retried failed posts now only repairs visit locations for the map, at `/api/cron/geolocation-repair`. `DISCORD_WEBHOOK_URL` and `SLACK_WEBHOOK_URL` are no longer read.

## 4.26.0 — 2026-12-09

- **Who Would Win is more accurate.** The model behind every win chance was rebuilt and checked against 262 well-known matchups. It picked the wrong winner in 24 of them before and in none now. Attack, defense and body weight count for more, and a clear advantage now gives a clear result: lion against hyena was 51% for the hyena and is 89% for the lion.
- **The fight is on neutral ground and all-out.** Every result is for an even fight with both sides at full ability and fighting to win. A calm nature does not lower a rating. About, the powerscaling guide and `llms.txt` say so.
- **A new Arena switch.** Who Would Win can move any fight onto dry land or into deep water. Animals out of their element are slowed, fight poorly or cannot fight there, and the screen says which. Published results stay the neutral ones.
- **How the model scored it.** The Verdict tab lists what each rating, body weight, a specialist edge, the arena and the numbers were worth, and to which side. Custom fights on Who Would Win have a Verdict tab now.
- **Groups follow one rule.** Ten times the numbers counts about the same as ten times the body weight, and adding a fighter never lowers a side's chance. Animals that fight as a team get full credit for their numbers; loners get a little less.
- **Specialists.** Eight hunters have an edge against their own prey only, each with its reason on the page: the mongoose against venomous snakes, the stoat against the rabbit, the fisher against the porcupine and five more.
- **68 animals have corrected ratings.** Tigers, crocodiles and the big constrictors came down to match their relatives; the lion, the cougar and the small cats came up. Power index, ranks, tiers, battle cards and link previews follow.
- **688 more matchup pages.** Every matchup page that existed keeps its address.
- The bracket game, the matchup pages and the API now give the same result as Who Would Win for the same fight, and the win chance bar no longer cuts off its number at 1% against 99%.
- The method, the before and after figures and the known limits are in `docs/ACCURACY_PASS_2026-12.md`.

## 4.25.0 — 2026-12-03

- **Who Would Win? Animal Quiz is out on Roblox.** Its page and its card on Games have Play on Roblox, and they and the home page say Live on Roblox. Coming soon is gone, and its questions now say where to play it and that it is free to play.
- **Both games have trailers.** Each game's gameplay, silent, plays on its page and its card on Games when you press play, and the home page shows the Animal Battle Stats one. The video files are ours, so nothing loads from another site.
- **The Roblox game's new name.** Animal Battle Stats is now Animal Battle Stats: 9 Islands RPG on Roblox, and its page, its Games card, the home page, its link preview and its structured data use that name.
- **The pictures are the ones on Roblox now.** Animal Battle Stats: 9 Islands RPG shows its icon (the ABS letters) and its thumbnail, a gorilla's card taking a hit. Its five older pictures are gone from the site, as they are from Roblox. The quiz shows its current icon and thumbnails.
- **The game as it is now.** The Roblox game page, its questions and the Roblox panel on Community describe it from its new Roblox description: the wild packs, each island's Alpha, gate guards and crown trials. The bench and the week's trial, which the game no longer has, are gone.

## 4.24.2 — 2026-12-03

- **The peregrine note says only what its source says.** The 389 km/h note on the peregrine page and the Fastest ranking no longer says the figure was "not published as a study" (Guinness World Records, the cited page, does not say that). It now gives the reason ornithologists doubted the 1999 dives: they started higher than peregrines normally dive from.
- **Fixed a doubled full stop** in the peregrine's "How fast" answer.

## 4.24.1 — 2026-12-03

- **The Fastest ranking says what it ranks.** It used to say every speed was measured. It now says speeds are timed or tracked in a study where one exists, otherwise as reported by a study, zoo or wildlife agency, and that each animal page names its source.
- **Why the peregrine falcon is not at 389 km/h.** The peregrine page and the Fastest ranking explain that the famous 389 km/h (242 mph) comes from 1999 experimental dives shown in a National Geographic documentary, not from a published study, and that the site lists dives tracked by radar or optical instruments (peregrine 184 km/h, gyrfalcon 209 km/h).

## 4.24.0 — 2026-12-03

- **25 more bite forces, with sources.** Among them the giant panda, red fox, striped hyena, giant otter, serval, piranha, African grey parrot, naked mole-rat, rabbit, Belgian Malinois and stag beetle. Every animal page names the study, the method and the teeth.
- **More top speeds.** Zebra, reindeer, tapir, mountain goat, musk ox, gyrfalcon (a 209 km/h dive, tracked), northern goshawk, sperm whale (tagged bursts), humpback whale and porcupine.
- **The bite and speed research pass is complete.** 82 animals now have a sourced bite force and every speed added today names its source. Animals with no real measurement stay blank rather than show a copied number.

## 4.23.0 — 2026-12-03

- **5 more bite forces, with sources.** Japanese macaque, maned wolf, scarlet macaw (measured on live birds), hornet and lobster (crusher claw).
- **2 more top speeds.** Guanaco and ruby-throated hummingbird (filmed in the wild).
- **Small bites read correctly.** Bites under 10 N now show one decimal, so the deathstalker scorpion's pincer reads 0.6 N instead of 1 N.

## 4.22.1 — 2026-12-03

- **The site says "win chance", not "odds".** Who Would Win, every matchup page, the Tournament, About, the powerscaling guide, the share cards and `llms.txt` now call the percentage a win chance. The word "odds" is gone from page text, button and screen-reader labels, descriptions and the pictures shared for each matchup, which now read "WIN CHANCE BY THE STATS". The layout of those pictures is unchanged.
- Two research sentences (Bengal tiger, betta fish) are reworded the same way, and a test now fails the build if a page says odds, bet or wager.

## 4.22.0 — 2026-12-03

- **11 more bite forces, with sources.** Black bear, coyote, dingo, clouded leopard, capuchin monkey, bull shark, coconut crab (claw), cuttlefish (beak), cockatoo (beak), and the deathstalker and emperor scorpions (pincer squeeze).
- **More top speeds.** Elk, beluga and capybara. The bighorn sheep now shows its running speed, 48 km/h timed by speedometer; the old 32 km/h was the speed of a ram's head-butt charge.

## 4.21.1 — 2026-12-03

- **The Roblox game page fits on phones.** On small phones the Play on Roblox button no longer covers the game's title: it has its own row under it. The follow links share rows instead of one per row, so the game's pictures come up sooner.

## 4.21.0 — 2026-12-03

- **10 more bite forces, with sources.** Wolverine, jackal, dhole, African wild dog, Arctic fox, badger, spider monkey, German shepherd, guinea pig and barracuda. Dogs and badgers use the same skull study as the wolf and hyena; the German shepherd and guinea pig were measured on live animals.
- **4 more top speeds.** Badger, meerkat, giant anteater and bald eagle (a dive), each with its source and kind.

## 4.20.1 — 2026-12-03

- **The Strongest bite ranking is open.** `/rankings/strongest-bite` lists every animal with a published bite force, in newtons. It used to send visitors to the Strongest ranking because no animal had a bite force yet.

## 4.20.0 — 2026-12-03

- **Bite force, with sources.** 31 animals now show a bite force, among them the lion, tigers, jaguar, leopard, snow leopard, gray wolf, hyena, grizzly, gorilla, saltwater crocodile, alligator, gharial, great white shark, megalodon, Komodo dragon, Tasmanian devil and hyacinth macaw. Each number comes from a published study: measured on live animals or estimated from skulls. The animal page says which, at which teeth, and links the study.
- **Bite force is shown in newtons (N) with pounds-force (lbf).** A bite is a force, and most "PSI" figures online are pounds-force under the wrong unit, so the site no longer uses PSI. "×N a human bite" now compares against a measured human bite of 847 N.
- **More top speeds, each with its source and kind.** New: snow leopard, leopard, cougar, chimpanzee, wildebeest, cape buffalo, alligator, beaver, Arctic wolf and megalodon (a model estimate). Speeds now say whether they are running, swimming, flight or a dive.
- **Speed corrections.** Kodiak bear 56 → 48 km/h (the old value had no source), budgerigar 34 → 47 km/h (the old value was a cruising speed), the hornet's speed is removed (no readable source), and the black mamba, peregrine falcon, sailfish, wild turkey and Tasmanian devil now cite their original studies or agencies.
- Bite force and speed are facts to read only: they do not change any rating, rank or fight result.
- Matchup pages show both bite forces when both animals have one, and the Strongest bite ranking lists every animal with a published figure.

## 4.19.3 — 2026-12-03

- **Matchup links with short names or the animals the other way round now open the right page.** `/compare/lion-vs-tiger` goes to Siberian Tiger vs African Lion, `/compare/gorilla-vs-human` to Human vs Gorilla, and everyday names such as hippo, rhino and killer whale are understood. The server answers with a redirect, so search engines follow it too; before, these links answered "not found" first. A pair without its own page opens Who Would Win with both animals picked.
- On Human matchup pages the name "Human" is plain text. It was a link that led nowhere, because the Human has no stats page.

## 4.19.2 — 2026-12-03

- **The quiz page names the game its Play button opens.** The green Play button at the top of every page opens Animal Battle Stats. On the Who Would Win? Animal Quiz page it now reads "Play ABS on Roblox" ("Play ABS" on smaller screens), and the Menu reads "Play Animal Battle Stats", so it is not mistaken for the quiz, which is still coming soon.

## 4.19.1 — 2026-12-03

- **Who Would Win? Animal Quiz is not out yet, and the site now says so everywhere.** Its page answers "Will it be free?" with "Yes. It will be free to play on Roblox when it opens." in the questions and their structured data, and nothing on its page, its card on the Games page or the games questions says it can be played today. The present-tense answers come back by themselves when it goes live.

## 4.19.0 — 2026-12-03

- **Our Roblox games, in one place.** The new Games page (`/games`) shows both games with their status: Animal Battle Stats, live on Roblox, and Who Would Win? Animal Quiz, an Animal Battle Stats spinoff that is coming soon. It answers the common questions about them and links the tier list.
- **A page for Who Would Win? Animal Quiz** (`/games/who-would-win-animal-quiz`): how a match works, the rounds, its pictures and questions. It has no Play button and no link to Roblox until the game is public.
- **A place for each trailer.** Every game shows "Official trailer: Coming soon" on its own key art. Once a trailer is added to the game's data file, it plays in that same place, the page does not move, and nothing loads from YouTube until it is pressed.
- **The Roblox game page** has the same trailer place and five pictures of the game, links to all games, and its title and description now fit a search result.
- **Home, menus, sitemap.** The home page shows both games, Games is in the top menu and the Menu, and the sitemap and `llms.txt` list them.
- The Menu's page icons no longer load with every page.

## 4.18.1 — 2026-12-03

- **Matchup pages keep their search title.** The page no longer swaps its title for a shorter one once it loads, so search engines read "Who Would Win in a Fight?" on every matchup page and the full title on Who Would Win. Picking a different matchup still names it in the tab.
- The old address `/compare/bald-eagle-vs-pelican` opens that matchup instead of a missing page.

## 4.18.0 — 2026-12-03

- **Search results that answer the question.** Animal pages are titled with the measurements people look for (speed, size, weight, strength) and their descriptions open with the numbers. Matchup pages are titled "Who Would Win in a Fight?" and their descriptions give the result in our model with both animals' weight and speed. Titles fit a search result instead of being cut off.
- **More on every matchup page.** How each animal fights and where it is weak, from its research profile, a question on where both live, and links to more matchups for each animal. These can be read before the fight; the verdict stays sealed.
- **More on every animal page.** Every matchup page for that animal, its human matchup, how big it is, and its place on each ranking.
- **Every ranking is one tap away.** The Animal Database and each ranking link all the others. Who Would Win offers 30 classic matchups, up from 14.
- **Faster on phones.** Sorting and filtering the Animal Database responds much sooner: it draws the first 60 animals and adds more as you scroll. Small pictures download at the size they are shown, which more than halves the pictures on the tier list. The first tap on a page no longer waits for sound to start, so that one tap is silent.
- **Fixes.** Guests no longer cause a failed request on every page. Buttons and tabs are named for screen readers on the database, matchup, vote, tournament and community pages. `/favicon.ico` answers. Tier list descriptions read "All mammals", and ranking titles are in title case.
- The site now records its slowest tap on a page view (which kind of page and button, how long), with nothing about the person, so slow spots on real phones can be found and fixed.

## 4.17.3 — 2026-11-23

- Added a Delete button for your own posts and replies in Community Talk.

## 4.17.2 — 2026-11-23

- Added Dumbo Octopus and Vampire Squid to site search, animal profiles, comparisons and the card collection. Their head-to-head matchup has its own page.

## 4.17.1 — 2026-11-14

- **The site describes the Roblox game that is live.** The game page, the home's Play on Roblox tile, the community and social panels, and the link preview now describe the game the way its Roblox page does. Every animal is a real photo card, duels are won by skill (strike, block, parry, guard break and each animal's own ultimate), there are nine islands and a voiced story, you can duel friends, and it plays upright or sideways on phones. The old game's words (holo-cards, battles in 3D, the walled city and the Citadel) are gone.
- **The game's own count.** The number of animals comes from the game's newest export, never typed.
- **The game page shows only what the game has.** The This week tab (Weekly Cup, Family of the Week, timed events), the old leaderboards and the Codes tab were the old game's, so they are hidden. The old game's pictures from its Roblox page stay off until the new ones arrive (`robloxThumbnails`).
- **Each animal's game strip.** It says whether the live game has the animal, the island it guards or lives on, and its own ultimate. The old families and two-move kit are gone.

## 4.17.0 — 2026-11-14

- **Play any matchup in Roblox.** Every Who Would Win screen has a Play this matchup in Roblox button. It opens the Roblox game on that fight, with you fighting as the first animal, and on a phone it opens the Roblox app. It shows only for one animal against one, and only when the game has both animals. Otherwise it keeps its place, hidden, so nothing on the page moves when it appears. The animals the game has come from its own export (`data/roblox-matchups.json`, refreshed with `scripts/roblox/import-matchups.js`).
- **Today's matchup is the game's.** The home's daily matchup is now the pair the Roblox game's own stage shows that day, counted with the game's daily rule, and it carries the same button. It turns at midnight UTC without a deploy. On phones it spans the screen.

## 4.16.1 — 2026-10-17

- **Accurate search update dates.** The sitemap now accounts for significant page and link changes as well as animal research dates, so today's home, collection and animal-page improvements are eligible for the normal changed-URL submission. Unchanged pages keep their real older dates; rebuilding does not mark the whole site as new.
- **Roblox details follow the game data.** The game page's island count and Ocean boss answer come from the shared website game catalogue, replacing an outdated boss name. No game files or saves change.

## 4.16.0 — 2026-10-17

- **Animals in the phone navigation.** Browse animals directly from the bottom bar. Cards remain in the home menu, account menu and full Menu. Home tiles fill their rows and classic matchups have direct links.
- **From animal research to your binder.** Each animal links to its own collectible card. The collection remembers that choice through email/password or provider sign-in, keeps recovery from temporary loading failures clear, and offers a compact expandable collecting guide.
- **Better account returns.** Cancelling provider sign-in keeps your intended destination. New Roblox signups can return to the chosen card; account-linking feedback returns to the relevant profile tab. Redirects reject sign-in loops and API destinations.
- **Search access and measurement.** Search and AI crawlers can read public pages while every crawler group excludes API routes. Collection filter URLs keep one canonical page, the text guide includes collecting, and animal-to-binder interest is measured without account details. Provider activation and fresh Google dashboard checks remain pending external access.

## 4.15.3 — 2026-10-16

- **The new ABS Satin logo.** The approved B artwork keeps the ABS letters, paw and background stat bars with the broader proportions. The header, home and Roblox pages, browser/app icons, collectible cards, shared pictures and link previews now use it. New asset URLs and refreshed image fingerprints prevent the previous logo from sticking in caches.
- **Reusable logo pack.** Transparent marks, wordmarks, social images, web icons, Roblox import files and a Claude handoff guide are exported from the preserved approved master. The Roblox game itself is unchanged.

## 4.15.2 — 2026-10-16

- **Photo credits for the Roblox game.** The game's next update stops naming photographers on its cards, and its Settings > CREDITS points here instead. The credits page now lists every photo the game uses too: where a game card uses a different photo from the site's, it is credited under that animal ("Roblox game photo"). The list has a search box (animal, photographer, photo title or license), and the menu's footer links to it.

## 4.13.4 — 2026-10-09

- **Linked game progress works again.** The Roblox game moved everyone's saves to a fresh start (new save storage) on 2026-10-08, and the site was still reading the old one, so linked trainer cards showed old progress. The site now reads the new saves.
- **The game's data is up to date:** the islands' boss titles (Pride of the Savanna, Jaws of the Swamp, Breaker of the Ice, Hunter of the Deep), the Ocean's summit boss (the orca), and the game's current looks and codes.

## 4.13.3 — 2026-10-04

- **The Roblox game is out.** The game panel now says 341 animals and shows its endgame: the Collection's Reach, the Citadel, endless sieges and trainer levels up to 500.

## 4.13.2 — 2026-10-04

- **Every animal is in the game now.** The Roblox game grew from 223 to 341 animals: every animal on the site except the pig-like ones (Warthog, Wild Boar). Trainer cards and game cards know all of them, plus the game's new endgame trophies and titles.

## 4.13.1 — 2026-10-04

- **The game's data is up to date** for launch day: the Roblox game now has 223 animals (Warthog and Wild Boar left the game; they stay on the site), its archetypes use the site's names (Heavyweight, Mastermind, Loudmouth, Brawler, Speedster), and renamed moves and looks (Canopy Call, Battle Rage, Fury Bite, Apex, Northern Lights, Blaze) show on trainer cards and game cards.

## 4.13.0 — 2026-10-02

- **No music anywhere on the site.** The share videos no longer have music (the beat, bass line, chords, fanfare and bells are gone). They now have sound effects only: wind, whooshes, card flips, footsteps, punches, thunder, a roar and a gorilla's chest beats, timed to the animation. The site's own sound effects lost every note, chime and beep too: buttons knock and rustle, hits are punches, a win is a gorilla beating its chest, a loss is the air going out and a thud, BattlePoints are pebbles knocking together, and countdowns are stomps.
- **Delete your account** from your profile (Account → Delete account), with your password, or your username typed out for an account that signs in with Google or Roblox. It deletes the account and its cards, BattlePoints, votes, fight calls, comments and chat messages (with the replies under them), its votes on other people's posts and its visit records, straight away.
- **No minimum age** for accounts. The terms and privacy policy say so, and parents can delete a child's account from the profile.

## 4.12.3 — 2026-10-02

- On a weak connection, the animal list behind search, Vote and Versus tries again once before giving up, and a failed try is no longer remembered until a refresh. Before, one dropped request could leave the Vote page saying the animals could not load.

## 4.12.2 — 2026-10-02

- **Privacy policy and terms of use** (/privacy, /terms), in plain language, linked from the menu and the log in and sign up screens. They describe what the site actually collects, what other players can see, who else gets data, cookies, how long things are kept and how to get your data or account deleted. Roblox and Google ask for both before letting everyone sign in with them.
- **More private by default:**
  - New Google accounts get a neutral player name (like trainer_4821) instead of one made from the email address or the person's real name. It can be changed on the profile.
  - Public profiles no longer show when a linked player is in the Roblox game (Playing now, Last played); that stays on your own profile. The public profile data no longer includes the Roblox user id.
  - The password reset link's email and token are kept out of Google Analytics and out of the address bar.

## 4.12.1 — 2026-10-02

- **The Roblox game shows as coming soon until players can open it.** Roblox still shows the game as unavailable, so every Play on Roblox button led to its "unavailable" page and /roblox showed 0 playing, 0 visits, 0 favorites and 0 likes. Each deploy now asks Roblox first: until the game is public, pages say coming soon. At launch, /roblox switches to live with real numbers by itself, and the next deploy switches every other page.
- **Forgot password is honest.** Until the site has an email service, it says reset emails aren't switched on yet and points to Discord, instead of saying a link was sent. Sign up no longer says to check your email then, and the profile hides the "Not verified" badge.
- Email can go straight to Resend's API (`EMAIL_WEBHOOK_TOKEN`), and DEPLOYMENT.md now covers email and Google sign-in.

## 4.12.0 — 2026-10-02

Phones get real pages, voting becomes a main feature, and animals get a proper size and speed section.

- **No more tiny windows on phones.** Every page now scrolls like a normal website: the header stays on top, the bottom bar stays at the bottom, and each section shows at full height (Safari's bars tuck away as you scroll). Before, the animal page's tabs, the animal list, rankings, tier list, tournament ratings, about and credits all scrolled inside a small box at the bottom of the screen. The animal card is big again on phones, and the Versus pick-and-fight row sits just above the bottom bar.
- **Vote** (new page, and the gold button in the middle of the phone's bottom bar):
  - **Who would win?** One matchup after another: tap the winner, see how the fans split and what the stats say. It's the same call as the Versus screen (+10 BattlePoints, bonus when the stats agree).
  - **Overrated or underrated?** One animal at a time against its rank. Every vote moves the fan rankings.
  - **Fan rankings** (most underrated, most overrated), your agreement with the fans and with the stats, **Share** for any vote, and **challenges**: after five fights, send friends your picks and they see how many they match.
  - Guests can vote too: their votes are saved on the device and count as soon as they log in.
- **Voting everywhere.** Every animal page has a big **Underrated / Overrated** vote under the card, with the fans' split, the animal's place with the fans and an "Ask your friends" share. The animal list shows the vote arrows on phones too (they used to appear only when sorting by fan votes). Vote is on the home page, in the tier list and in the menus. Shows moved from the phone's bottom bar to a button in the header.
- **Size & speed** on every animal page (Stats tab), instead of the plain weight/length/speed strip: a drawing of the animal next to a person, to scale (a credit card or a coin for small animals), and each measurement next to something everyday ("As heavy as 3.3 cars", "3.7× a person's height", "Faster than Usain Bolt") with where it ranks among all animals ("Heavier than 98% of animals").
- **Animal powerscaling guide** (/powerscaling): what animal powerscaling is, the S to F power scale with each tier's strongest animal, the top ten, how an animal is scaled, the classic debates settled with odds, the category leaders and a FAQ. Linked from the home page, about, the menu and llms.txt for AI assistants.
- **Wrong addresses find their page:** a matchup typed the other way round (/compare/african-lion-vs-siberian-tiger) opens the real page, any other pair opens in Versus, and /stats/lion opens the African Lion.
- Fight calls can be made up to 60 times per 10 minutes (was 30), the same as animal votes, for the Vote page.

## 4.11.0 — 2026-10-02

The Roblox game and the site, connected. Connect your Roblox account once and your game progress comes to the site by itself.

- **Your trainer card on your profile.** The Roblox tab shows your progress in the game, read from your save: trainer level and XP, your team with each animal's level and stars, animals collected (and seen) by rarity, all eight islands (seal broken, boss beaten, Showdown medal, LEGEND tier), trophies with your trophy level and the full trophy list, battles won, best streak, Weekly Cup medals, Sky Trail best time, Photo Safari, keepsakes and your login streak. **Playing now** shows while you are in a server. It updates when you open it (at most once a minute), and **Sync now** reads it straight away.
- **Your game animals join your card collection.** Every animal you have in the game is added to your binder on the site, with its level in the game on the card, and new ones flip in when you open it. Animals that are in the game carry a Roblox mark, and **In Roblox** filters the binder to them.
- **Other players' progress.** Public profiles show a connected player's trainer card (never their Coins). Their Roblox name only shows if they turn on **Show my Roblox name on my public profile**; the Roblox avatar and id never do.
- **Every animal page says how it is in the game:** its rarity and island (or the island it rules as boss), its family and its two moves, with a link to collect it.
- **/roblox has a This week tab:** this week's Weekly Cup, Family of the Week (with its animals) and featured island, the next four weeks, and live countdowns to the next stampede, raid, tournament, Coin Frenzy and nightfall. It is the game's own schedule, so it matches every server.
- **The codes on /roblox come from the game itself,** so they always match what the game accepts.
- New cards from the game post once to the activity feed and Discord ("🎮 Bob brought 14 cards over from Roblox"); the owner can switch that off in Events > Settings, which also shows whether the site can read the game's saves.
- Progress only goes from the game to the site. Roblox allows in-game rewards for things done off Roblox only as public promos, so nothing on the site gives anything in the game.

## 4.10.0 — 2026-10-02

- **Card collection.** Collect the battle cards, one of every animal (344), in your own binder at **/collection** (Menu → My card collection). Cards you don't have yet are greyed out; tap one you have to open it in 3D. Filter by have / need, tier, group or name.
- **How to get cards, and nothing is random** (no packs, you always know which card you get):
  - **Pick a starter:** African Lion, Harpy Eagle or Komodo Dragon, once.
  - **Card of the day:** free every day, the same as the home page's Animal of the day (its tile now says *Free card*). If you already have it, you get BattlePoints instead.
  - **Call a fight right:** win the card of the animal you backed.
  - **Finish a ranked tournament:** win your champion's card.
  - **Buy one by name** with BattlePoints: S 500, A 300, B 160, C 100, D 60, F 40.
- **Show it off.** Profiles show how many cards a player has and their best six, and link to their binder (`/collection?u=<name>`), which anyone can look through.
- New cards appear in the activity feed and the Discord feed ("🃏 Bob collected the Orca card"), and can be switched off in Events → Settings like any other event.
- The Rewards page points BattlePoints at the collection too.
- The build draws a small version of every card for lists, so the binder loads quickly.

## 4.9.0 — 2026-10-01

- **Better link previews everywhere.** Every section page now has a preview of its own, drawn from the real battle cards: the home page ("Who would win?" with a fan of the top five), All animals, the tier list and each group's tier list, the rankings and every ranking (its top three on a podium), Versus, Tournament, Community and How ratings work. Each preview's address changes whenever it is redrawn, so apps that cached an old preview (or just the logo) fetch the new one. The home page also names the preview as its main image for Google.
- **Shared fights preview the right fight.** Sharing a one-on-one fight that has its own page now sends that page's link, whose preview is that fight's cards and odds; any other fight sends Versus, whose preview no longer shows Lion vs Tiger's odds.
- **Save to Photos.** On iPhone and iPad the share sheet has **Save to Photos** (the share sheet with only the picture, video or GIF, so it offers Save Image / Save Video), and the Card tab's Save the card puts the front and back in Photos.
- **The videos have sound.** Each video has its own soundtrack, made in the browser like the site's sound effects: a beat with the card rising in, glints on the foil, whooshes on the flips, a rising note for each stat bar, and a hit for the call to action; the face-off gets the cards sliding in, the VS slam, then the K.O. and a fanfare, a bell for a draw, or a tense sting for a challenge. The preview plays muted with a Sound button.
- **GIF.** A new GIF option makes the card video (or the face-off) into a looping GIF for chats and Discord.
- Fixed: the Discord activity feed's logo pointed at a missing file; posts about an animal now show its card instead. The app manifest has the site's colours and description.

## 4.8.1 — 2026-10-01

- **Sharing a card no longer gets stuck on "Drawing the card…" on iPhone.** The share picture waited on Safari's font loading and on the canvas handing back its picture, and on some iPhones neither ever finishes. Now the fonts the page already has are used straight away (and the wait is capped at 3 seconds), a picture the canvas will not hand back is taken another way after 4 seconds, an image that stalls gives up after 15, and if anything still goes wrong the sheet says so ("Tap Card to try again") instead of waiting forever.

## 4.8.0 — 2026-10-01

The owner's Events tab (Community → World stats → Events) and the Discord activity feed, fleshed out.

- **Which page, not just "page view".** Every page is named: "Cassowary", "African Lion vs Siberian Tiger", "Versus: 10 Humans vs Gorilla" (Versus now sends the matchup it shows), "Rankings: Strongest", "BREAKOUT, Episode 1: The Transfer", "Bob's profile".
- **Accounts left out of tracking.** RamiNoodle733 is not tracked by default: nothing it does is stored, counted or posted to Discord. Add or remove accounts in Events → Settings, and delete an untracked account's past events. A browser that account signs in on stops sending page views even when logged out, and **Don't track this browser** does the same for any device.
- **Choose what goes to Discord:** page views every time, only the first page of each visit, or never; and any other event type (logins, votes, chat...) on or off. Events that are not posted are still stored and listed.
- **Better Discord posts.** Titles say what happened and link to it ("🛬 Cassowary", "⚔️ Fight: African Lion vs Siberian Tiger", "🔓 Bob logged in"). Guests get a tag (Guest a1b2c3) so one visitor can be followed; a landing says where they came from and whether they have been before ("Back for their 3rd visit, last 2 days ago"); leaving lists the whole visit ("Home → Cassowary → African Lion vs Siberian Tiger"). Players link to their profiles, animals to their pages.
- **Events tab, three views.** *Live*: who is on the site and on which page, the last 24 hours (page views, visits, visitors, sign-ups, logins, fights, votes, comments, chat, tournaments), the most viewed pages, where visitors came from this week, active players and the Discord backlog. *Events*: every event in words, filterable by type (or "all but page views"), player, page, Discord status, or one visitor; tap one for its details. *Settings*: untracked accounts, this browser, and Discord.
- Fixed: on phones a faded message ("Saved") kept catching taps meant for the buttons under it.

## 4.7.2 — 2026-10-01

- **Home page on phones:** the card ring no longer runs over the Daily matchup and Animal of the day tiles. Squeezed into one screen, the ring got what was left after the menu and its front cards (which lean toward you) hung over the tiles. On phones the home page now scrolls: the menu, then the ring at a proper size with bigger cards, then the tiles, the Roblox tile and the Just researched strip, all whole. Tablets fit it on one screen.

## 4.7.1 — 2026-10-01

- **The 3D card opens at once.** It used to be drawn on the phone each time from about 20 pictures, which was slow and, on some iPhones, never finished ("Printing the card…"). It now shows the card the build already drew (the build redraws every card whenever its stats or art change), so opening it is a ~320 KB download. The build draws two more files per animal for this, the front's background and what sits over the foil, so the foil still moves between them.
- Sharing an animal's card uses the same files, so the pictures are ready in a moment.
- If the card can't load, the viewer says so and offers Try again instead of waiting forever.

## 4.7.0 — 2026-10-01

The battle cards now go wherever the site's pages go: link previews, Google and AI assistants show the card.

- **Every card is a picture on the site.** The build draws all 344 cards, front and back, with the same code as the 3D card, and publishes them at `/images/cards/<animal>.webp`. Animal pages have a new **Card** tab with both sides, Turn it in 3D, Share and Save the card.
- **Link previews are the cards.** An animal page's preview (in Google, ChatGPT, Discord, iMessage, X...) is its card with its rank, tier, power and stat bars. A matchup page's preview is the two cards squared up with the odds, or "Dead even · A draw" for a draw; all 906 matchup pages have one, and so do the 41 Human pages and Versus. Matchup verdicts show the same picture.
- **Made for search and AI answers:** each animal page describes its card front and back as images of the page (JSON-LD `ImageObject` with a caption that reads the card out), matchup pages name their face-off as the page's main image, the image sitemap lists the cards first, and `llms.txt` / `llms-full.txt` link every card and face-off.
- Each picture's address changes when its card does, so previews never show an old card.
- The cards are drawn in Node with `@napi-rs/canvas` (`scripts/images/build-cards.mjs`) and reused between builds when nothing changed; a full redraw takes about two minutes.

## 4.6.0 — 2026-10-01

- **Fights are no longer left to chance.** On Versus the side the odds favour always wins, and the same matchup always plays out the same way, blow for blow. A matchup the odds put at 50-50 ends in a draw: the bell goes with both fighters still standing. 25 matchup pages are draws (Python vs Reticulated Python, Cape Buffalo vs Water Buffalo, Martial Eagle vs Golden Eagle...); their verdicts, descriptions and answers now say so, animal pages show D in Matchups next to W and L, and the About page explains the rule.
- **Hold to speed up.** During a fight, hold anywhere on the screen (or the Hold to speed up button, or Space) to run it at 4× speed; let go to watch at normal speed.
- **Fight calls follow the same rule:** calling the favourite is the right call. A draw can't be called, and once you've seen how a matchup ends (Show, or fighting it first) it can't be called that visit. Calls made before today keep their result.
- The share pictures and videos know draws too: "It's a draw", with a silver DRAW plate on both cards.
- `CALL_SECRET` is no longer used.

## 4.5.0 — 2026-10-01

Every animal is now a collectible card, like the Injustice trading cards, and sharing sends the card, not just a link.

- **The ABS card.** Each of the 344 animals has a full-size card. The front is the site's card at full size: the animal over its biome, the tier shards and a holographic foil, power, the tier crest, the archetype on a gold tag (Striker, Heavyweight...), the name plate and the card number (No. 114/344). The back is laid out like an Injustice card back: the barcode strip with the number and tier stars, a portrait, all six stat bars, two abilities and two traits with their metal icons, the conservation status, the measurements and the signature move with what it does.
- **The card in 3D.** Animal pages have a Card button: the card opens on the arena floor and can be turned by dragging (it keeps spinning a little and settles on a side), flipped with a tap or the arrow keys, and on a computer it leans toward the pointer. The foil and the gloss move with the light. A link like `/stats/cassowary#card` opens straight to it.
- **Share the card.** Share on an animal page offers the card, the front and back side by side (4:5, made for Instagram, X and Discord) or an 8-second video for Reels, TikTok, Shorts and Stories: the card rises in, the foil catches the light, it flips and the stat bars fill. Phones open the share sheet with the picture or video attached; anyone can save it or copy the link, which opens the card in 3D.
- **Share a fight as a face-off.** Versus shares the two cards squared up across the VS emblem: before the fight a challenge with the odds hidden ("make your call"), after it the result, with the winner's card glowing under a WINNER plate and the loser drained of colour with a K.O. stamp, and the odds. Crowds are named on a gold plate under their card ("10 Humans"). There is a face-off video too: the cards slide in, the VS slams down and the loser gets knocked out.
- New art for the cards (`scripts/assets/build-ui-cards.py`): metal frames for each tier with an engraved groove and corner rivets, the tier shards and biome backdrops at card resolution, and a holographic foil of hex facets that flash as the card turns.
- The card code loads only when someone opens a card or shares, so pages are no heavier.
- Fixed: the smallest insects (mosquito, army ant, bombardier beetle, honey bee) showed a weight of "0 g"; they now show milligrams.

## 4.4.0 — 2026-09-30

- **Halal wording across the site.** No Greek or Roman mythology, other religions' gods or figures, or superstition in anything the site says:
  - Card archetypes: Titan is now **Heavyweight** (Blue Whale, Megalodon, Sperm Whale and others), Mage is **Mastermind**, Bard is **Loudmouth**, Speed Demon is **Speedster**, Berserker is **Brawler**.
  - Ability and trait names: Titanic Lunge is **Massive Lunge**, Prairie Juggernaut **Prairie Bulldozer**, Rolling and Island Colossus **Rolling** and **Island Giant**, Flock Siren **Flock Alarm**, and the "Ghost" names are now "Shadow" or "Silent-Wing".
  - Rewards: the Oracle title is **Sure Shot**, the Oracle Eye frame **Eagle Eye**, the Aurora frame **Northern Lights** (owned items carry over).
  - Research text: "myth" and "magical" phrasing, a kraken, the Olympics, lucky storks, a totem, a Greek Fate, a "spirit" name and belief and ceremony lines are rewritten plainly; biology terms named after mythology read "jellyfish", "larvae" and "young".
- `lib/wording.js` holds the rules. The research import applies them to everything it generates, so future research stays clean, and `test/wording.test.js` fails if any of that wording comes back.

## 4.3.0 — 2026-09-30

Phones first: every page reachable, nothing cut off, tested in Safari (WebKit) at iPhone SE, iPhone 13 and Pro Max sizes.

- **Phone navigation:** the bottom bar is Animals, Versus, Tournament, Shows and Menu. Menu opens every page as a big tile (Home, Animals & rankings, Who would win?, Tournament, Tier list, Shows, Community, Rewards, Roblox, How ratings work), above the bar, with room for the iPhone home indicator.
- **Rankings are the Animals page.** /rankings and every /rankings/... page is the Animal Database opened on that ranking, with its own heading and FAQ. A Rank-by rail (Power, Strongest, Toughest, Most agile, Stamina, Smartest, Special, Heaviest, Fastest, Longest, Bite, Fan votes, A–Z) switches between them; # is the place in the current ranking, with medals for the top three.
- **Shows on phones scroll as one page:** the full description, every episode, the cast and the platforms are reachable; the tabs stay pinned while you scroll. The show-logo tabs are back (a rule had hidden them).
- **Safari fixes:** the display font is drawn at its real weight (Safari showed the variable font thin); the home card ring no longer shows mirrored cards; iPhones do not zoom into search fields; short screens (iPhone SE with toolbars) scroll without panning sideways; blur behind dialogs works.
- **Bigger touch targets:** votes, comment votes, filters, the Show odds button and small links are at least about 32px on touch screens.
- `scripts/verification/mobile-audit.mjs` checks pages in WebKit at iPhone sizes for content hidden behind the bar, clipped text, sideways overflow and small tap targets.

## 4.2.0 — 2026-09-30

Every surface is now drawn art made for the site, not CSS shapes.

- **Real textures:** seamless hex-plate textures (lit bevels, grain, wear) for the page, the panels and the cards, rendered by `scripts/assets/build-ui-textures.py`.
- **Card art:** metal tier frames with corner rivets, tier-coloured diagonal shards, and a dark biome scene behind every animal (savanna, forest, jungle, wetlands, desert, mountains, arctic, ocean; `scripts/assets/build-ui-scenes.py`). S-tier cards carry a gold foil that drifts.
- **Versus arena:** the fight happens on a spotlit hex floor.
- **Metal buttons and panel frames:** gold, steel, silver, red and green button plates and a hairline panel frame with corner brackets.
- **New icons:** 47 gold and silver metal icons replace the old cartoon icons everywhere (`scripts/assets/build-ui-icons.py`), with a new BattlePoints coin, treasure chest and XP badge. Level badges use the level emblem everywhere.
- **Voting is in the Animals page:** every row has up and down votes (one a day, BattlePoints and XP as before), and Rank by has Community votes. The Rankings pages keep their votes too.
- **Share pictures and link previews** use the same textures, shards and arena.
- Fixed: the page's own background was covering the backdrop layers behind it.

## 4.1.0 — 2026-09-29

- **Share a fight as a picture.** Versus has a Share button that draws a 4:5 card (made for Instagram, TikTok photos, X and Discord): both animals, their tier crests and power, the VS emblem and the site address. Before the fight it is a challenge ("make your call", odds hidden); after the fight or Show it names the winner and the odds. Phones open the share sheet with the picture attached; anyone can save it or copy the link.
- **High stats stand out.** In the Animal Database, 90+ ratings glow gold, 80s are bright white and weak ratings fade back; S-tier power numbers are gold. Animal pages light up elite stats the same way.
- **Rankings live in the Animals page.** "Rank by" sorts all 344 animals by overall power, strongest, toughest, most agile, most stamina, smartest, best special abilities, heaviest, fastest, longest or strongest bite. Rankings left the top menu (its pages remain, each with a Full table link), so the menu is Animals, Versus, Shows, Tiers, Tournament and Community.
- **Clearer compare picks:** the + on each row is now a gold VS button. Tap VS on two animals and fight them.
- **Random fight** on the home screen deals a surprise matchup.

## 4.0.0 — 2026-09-29

A complete redesign, modelled on the Injustice trading cards.

- **One look everywhere:** charcoal hex-mesh panels in thin silver frames, condensed white capitals, and one accent colour (gold). The old cyan, orange and navy are gone. Menus and tabs are flat and text-first, buttons come in three sizes (34, 42 and 50 px), and the top bar and phone dock use one set of clean icons.
- **Real badge art:** tier crests (S to F, and the Human) with metal rims and engraved letters, a gold hex level emblem, gold, silver and bronze medals for the top three, and a VS emblem. They are drawn from the site's own display typeface by `scripts/assets/build-ui-badges.py` and live in `images/ui/`.
- **Cards:** every card has the Injustice front: diagonal tier-coloured stripes behind the animal, the "Animal Battle Stats" band down the side, the power number, a tier crest and a dark name plate with a gold chevron.
- **Every stat has its own colour and icon** (attack red, defense blue, agility green, stamina orange, intelligence purple, special teal), on the slanted segmented bars, with MAX at 100.
- **The Animals page is a full database:** one sortable table of all 344 animals (rank, tier, power, all six stats, weight, top speed), fast filters by group and tier, search by name or species, a Cards view, and a compare tray: tap + on any two animals and fight them. On phones the table shows the column you sort by.
- **Animal pages are the back of the card:** a framed portrait with the power, crest and number, the name plate, the measurements, and the Stats, Abilities (with the card's dotted-leader layout), Facts, Matchups, Analysis, Sources and Talk tabs.
- **Versus:** gold against silver instead of blue against orange, both health bars gold, the tale of the tape in each stat's colour (the side that leads stays bright), and on phones the stats scroll with room to read while the call and the Fight button stay pinned at the bottom.
- **Tier list and rankings** use the crests and medals; the home page, rewards and community menus share one tile style; the phone home carousel no longer squeezes its cards.

## 3.11.0 — 2026-09-29

- **The slanted segmented stat bars are back**, in one colour, on animal pages, the animal list preview, the Versus tape (cyan left, orange right) and the tournament.
- **Animal pages read like a database:** weight, length, top speed, bite force, lifespan and habitat sit under the photo; the name line carries the rank and tier; the chips are plain; no glowing, pulsing podium. Tabs are named Stats, Abilities, Facts, Matchups, Analysis, Sources and Talk.
- **Body size counts in every fight:** an animal ten times heavier gains about 8 points. Close classics barely move (lion vs tiger is unchanged); big mismatches make sense now (a house cat no longer beats a German shepherd one time in three).
- **Human vs animal pages** for 41 animals (/compare/human-vs-gorilla and more), answering "can a human beat a gorilla?" and "how many humans would it take?". The Human's ratings are more realistic (one unarmed man beats a gorilla about 1 time in 5; 4 men are favoured).
- **Versus:** crowds stand as a tidy pack (the fighter in front, two more behind), the odds can be hidden again after Show, and a Random button deals a random matchup.
- **Search and AI:** titles aimed at what people search (who would win, animal matchups, compare animals, animal rankings, powerscaling), a Gila Monster vs Salamander page that answers the Siberian salamander question, and llms.txt now lists every popular matchup with its winner and odds, plus how many men it takes against 41 animals.
- **Cleaner everywhere:** every animal card has the same background (the tier frame is the only colour that means something), a quieter background, Tourney is now Tournament, the tablet Versus layout uses the whole screen, and the Community page no longer shows "[TITLE UNAVAILABLE]" for the Roblox game.

## 3.10.0 — 2026-09-29

- **Who would win, rebuilt.** All six battle stats and the key measurements (weight, top speed, bite force, size) sit side by side as one tale of the tape, readable at a glance on phones and desktops without scrolling. Each fighter has one colour (cyan on the left, orange on the right). "Change" opens a searchable picker, and the popular matchups sit at the top of it.
- **No spoilers.** The win odds stay hidden until you fight or press Show, so calling the winner is a real call.
- **Group fights.** Set how many of each side are fighting: 500 gorillas vs 23 army ants, 10 humans vs a gorilla, 2 lions vs a tiger. Numbers count for a lot, but much smaller animals get less from them against much heavier ones.
- **Human.** An average adult man (unarmed, untrained) can step into the ring, shown as a silhouette. Humans are not ranked or listed with the animals.
- **Search understands matchups.** Type "lion vs tiger" or "100 men vs gorilla" in search and go straight to the fight.
- **Cleaner look.** One colour for every stat bar across the site, flat panels without the honeycomb texture, animal pages that show the stats first, and a phone top bar with only search, rewards, your profile and the menu (sound and the Roblox game are in the menu).
- **Shows** fit the screen like the rest of the site: the hub has a tab per show and a Rewards tab; show and episode pages keep their lists and transcripts in tabs that scroll inside.

## 3.9.0 — 2026-09-29

- **Shows.** The ABS Originals series have a home on the site: [/shows](https://animalbattlestats.com/shows) lists BREAKOUT, DEDUCTION and FASTEST, each show has its own page (season poster, every episode in order, the cast linked to their animal stat cards, the full season in one video, and links to every platform), and each of the 26 episodes has a page with the player, the transcript and "up next" when it ends. Shows is in the top menu, the phone dock and the home menu.
- **Watch and earn.** Signed-in players earn 25 BattlePoints and 20 XP the first time they watch each episode to the end, a title for finishing each show (Escape Artist, Case Closed, Photo Finish), the ABS Originals card frame for all 26, and 30 BattlePoints for following Animal Battle Stats on each social account (the ABS Insider title after 3). Guests see their progress on their own device.
- **Search and AI assistants.** Show and episode pages carry TV series, episode and video structured data with transcripts; the sitemap lists every episode as a video; llms.txt and llms-full.txt describe every show and episode. The site's links to its accounts now include TikTok, Facebook and LinkedIn. The About page description no longer shows a code placeholder.
- **Google Analytics** is back (it stopped when the old app was removed): page views plus episode plays, completions, follow clicks and outbound show links. It loads after the page has finished loading.
- **Names.** New usernames and display names are checked against the owner's rules (swearing, sexual words, LGBT words, other gods and idols, slurs, drugs, alcohol and gambling, and names like "admin"), with innocent words like Essex, Godzilla, raccoon and cockatoo allowed. Names that already break the rules are hidden from everyone as "Player 1a2b" until the player picks a new one. Chat and comments mask the same words.
- **Admin.** The owner's account is an admin, and a new admin page lists players and the names to check, hides a name, restores it, renames a player, mutes or unmutes chat and comments, and gives moderators their role.
- The home page card carousel no longer picks up card pictures and links when you drag it.

## 3.8.0 — 2026-09-29

- 3 new animals join the roster, which grows from 341 to 344: Bushmaster, Goliath Grouper and Thresher Shark. Each has a full research profile and a credited photo of an adult animal from Wikimedia Commons.

## 3.7.0 — 2026-09-29

- 24 new animals join the roster, which grows from 317 to 341: Ball Python, Bearded Dragon, Bowhead Whale, Canary, Chinchilla, Corn Snake, Eclectus Parrot, False Killer Whale, Fancy Rat, Fin Whale, Guinea Pig, Humboldt Squid, Hyacinth Macaw, Japanese Spider Crab, Leopard Gecko, Maine Coon, Rabbit, Red-eared Slider, Rosy-faced Lovebird, Russian Tortoise, Sun Conure, Syrian Hamster, Wild Turkey and Yellow-naped Amazon.
- The rest of the pets arrive: more parrots (hyacinth macaw, eclectus, sun conure, lovebird, yellow-naped amazon, canary), pet reptiles (Russian tortoise, bearded dragon, leopard gecko, ball python, corn snake, red-eared slider) and small pets (hamster, guinea pig, rabbit, chinchilla, fancy rat, Maine Coon). The hyacinth macaw has the strongest bite measured in any bird so far, about 540 newtons.
- Every new animal has a full research profile and a credited photo of an adult animal from Wikimedia Commons.

## 3.6.0 — 2026-09-28

- 22 new animals join the roster, which grows from 295 to 317: African Grey Parrot, Betta Fish, Budgerigar, Cockatiel, Common Death Adder, Common Eland, Ethiopian Wolf, Fisher, Giant Forest Hog, Goblin Shark, Goldfish, Indian Rhinoceros, Mexican Red-knee Tarantula, Ocean Sunfish, Oceanic Whitetip Shark, Pygmy Hippopotamus, Red Deer, Russell's Viper, Saw-scaled Viper, South American Coati, Striped Hyena and Takin.
- The first pets arrive: parrots, a budgie and a cockatiel, a goldfish, a betta and a red-knee tarantula, each researched as an animal (wild range, measurements, measured bite force where one exists) like the rest of the roster. More pets are on the way.
- Every new animal has a full research profile and a credited photo of an adult animal from Wikimedia Commons.

## 3.5.0 — 2026-09-28

- 22 new animals join the roster, which grows from 273 to 295: Aardwolf, American Pit Bull Terrier, Basking Shark, Belgian Malinois, Binturong, Black-footed Cat, Black-necked Spitting Cobra, Boomslang, Brown Hyena, Caucasian Shepherd Dog, German Shepherd, Giant Otter, Greyhound, Jaguarundi, Kea, Martial Eagle, Northern Goshawk, Pallas's Cat, Rottweiler, Sand Cat, Southern Ground Hornbill and Wedge-tailed Eagle. Each has a full research profile and a credited photo of an adult animal from Wikimedia Commons.
- Every animal on the site is now researched. The last 26 (Spider Monkey to Zebra) still showed placeholder ratings, some of them absurd (a zebra with Attack 1.4, a walrus with 1.7); they now have researched measurements, ratings, abilities, fun facts and sources like the rest. Each profile describes the species in its photo: griffon vulture, swamp wallaby, lowland tapir, toco toucan, Pacific bluefin tuna, Przewalski's horse and plains zebra.
- Stingray has a new photo of a southern stingray, the species its profile describes (the old one showed an eagle ray).

## 3.4.1 — 2026-09-28

- Discord gets a message for every site visit again, with the visitor's page, place, device and where they came from, and the Community page's World stats (visits, page views, the globe, activity by day, top pages and places, the live event stream) count new visits again. Since the September 24 rebuild, every page view was dropped before it was saved.

## 3.4.0 — 2026-09-28

- 48 new animals join the roster, which grows from 225 to 273: Aardvark, Africanized Honey Bee, Alligator Snapping Turtle, Arapaima, Asian Elephant, Bearded Vulture, Bengal Tiger, Black Caiman, Blue-Ringed Octopus, Bombardier Beetle, Bonobo, Brazilian Wandering Spider, Crowned Eagle, Eastern Brown Snake, Elephant Seal, Eurasian Eagle-Owl, Fighting Bull, Flying Fox, Fossa, Gaur, Gharial, Giant Panda, Goliath Tigerfish, Greenland Shark, Gyrfalcon, House Cat, Humpback Whale, Indian Cobra, Inland Taipan, Kangal, Kodiak Bear, Leopard Seal, Mako Shark, Markhor, Mosquito, Nile Crocodile, Philippine Eagle, Portuguese Man o' War, Sperm Whale, Steller's Sea Eagle, Stonefish, Sydney Funnel-web Spider, Tibetan Mastiff, Titan Beetle, Vampire Bat, Water Buffalo, Wels Catfish and Whale Shark.
- Every new animal comes with a full research profile like the rest of the roster: measurements, six battle ratings and twelve detailed ratings set against the most similar animals already on the site, special abilities, fun facts, a written profile and a list of sources.
- Every new animal has a real photograph of an adult animal from Wikimedia Commons, cut out and credited (photographer and license on `/credits` and each animal's Sources tab). Each also gets its own profile, matchup and tier pages and a share card.
- Only animals people have seen alive join the roster: living species and domestic breeds, never animals known only from fossils.

## 3.3.0 — 2026-09-27

- BattlePoints, like the Roblox game's coins: every fight call, animal vote, comment and ranked tournament pays BattlePoints, XP and Season Pass XP (up to a daily limit each), and they fly into the header.
- Call it on every Who Would Win? matchup: pick the winner, then watch the fight the server drew for you. Right calls build a streak that pays a growing bonus and earns titles.
- New Rewards screen, built like the game's menus: a menu on the left (daily reward, quests, Season Pass, shop, how to earn) with badges for anything ready to claim, and one page at a time. A 7-day daily reward with a weekly streak shield, three daily quests and a chest, the free Season 1 Pass (30 tiers, ends December 1 like the game's), and a shop of profile card frames and titles. Looks only; nothing random or sold for money.
- The Roblox page is now one game screen: the game card (Play on Roblox, live numbers, Discord, your Roblox account) beside a stage with Trailer, Gameplay, Codes, Leaderboards and Questions tabs.
- Community has a World stats view again, with the in-depth numbers the old site had: who is online now, site visits and page views, members, votes, comparisons, comments and tournaments, the visitor globe, activity by day over 14 days to all time, the busiest places, pages and actions, a searchable list of places with each place's pages, actions and devices, and for the owner the live event stream with Discord delivery and retries. The Arena gains animal records (most compared, most discussed, tournament champions, best win rate, risers) and more comments on demand.
- The Discord activity feed posts every page view again (as the old site did), shows where visitors came from again, and posts deleted comments and level-ups. "Online now" counts are real again.
- Every screen fits the window without scrolling the page, on desktop and on phones: Home, Versus, animal profiles, Tournament, Rewards, Roblox and Community. The top bar no longer runs off the edge on mid-size screens.
- Profiles and the player leaderboard show the frame and title a player wears.
- The home page's spinning cards turn smoothly at the same speed on every screen and pause when off screen.
- The PLAY buttons now carry the game's website join gift, and the Roblox page lists the game's codes.

## 3.2.0 — 2026-09-27

- The Animal Battle Stats Roblox game is live: Play on Roblox buttons across the site open the game, and the site shows its live player numbers and leaderboards.
- Rebuilt the Roblox game page as the game's official page: Play on Roblox, a trailer player and screenshot row, a Gameplay video grid (muted clips that loop while on screen, or YouTube videos) with "Video pending" slots until the videos are added in `data/roblox-game.json`, live player numbers, the game's global leaderboards and a FAQ. The text-only "What's inside" section is gone.
- Added Roblox sign-in: Continue with Roblox on log in and sign up, and Connect Roblox on the Roblox page and a new Roblox tab on the profile, which shows the player's Roblox name, avatar and in-game stats. OAuth 2.0 with PKCE; switched on by `ROBLOX_CLIENT_ID` and `ROBLOX_CLIENT_SECRET`.
- The Roblox logo now marks the Play and sign-in buttons, the header, the mobile dock and the Community panel, with a trademark notice.

## 3.1.0 — 2026-09-24

- Replaced 216 animal images with real photographs of adult animals from Wikimedia Commons, cut out and credited (photographer and license on `/credits` and each animal's Sources tab). Image URLs carry a content hash so replacements reach every visitor.
- Rebuilt Tournament as a game screen: bracket size and division, pick-the-winner fights with stats odds and fan picks, stats pick and round sim, champion podium with recap, and a battle ratings leaderboard. Ranked brackets for signed-in players go through the server-owned bracket API.
- Fixed ranked tournament completions being rejected whenever the second-listed animal won a first-round fight.
- Rebuilt Community as a hub: arena discussion with replies and votes, animal comment feed, fan favorites, player leaderboard, site numbers and a Roblox game panel.
- Rebuilt log in, sign up, password reset and profile (level, XP, BattlePoints, profile animal picker, notification settings, Google link); public player cards at `/profile/<username>`.
- Added Talk tabs with comment threads to every animal page and Versus matchup.
- Generated 1200×630 social preview cards for every animal, matchup and section.
- Added IndexNow (`npm run seo:indexnow`) and a data handoff note for the Roblox game (`docs/SITE_DATA_FOR_ROBLOX.md`).

## 3.0.0 — 2026-09-24

- Redesigned the site as a game: fitted screens without page scrolling, holo animal cards, Injustice-style segmented stat meters, biome arenas, 3D card tilt, synthesized sound effects and the Roblox game's icon set.
- Imported the automated research profiles (199 animals) into the canonical catalogue, with sources, abilities and derived ratings; 0 speed or bite force now means "no reliable measurement".
- New Versus screen with animated fights, tier lists, stat leaderboards, 600+ static matchup pages, a Roblox game page, llms.txt and structured data for search and AI assistants.
- Retired Battle Lab (`/battle` redirects to Versus).

## 2.21.3 — 2026-09-14

- Repair the four-button Home grid, short-phone footer clearance, and mobile animation frame skipping.
- Load shared header corrections for direct app entry; reserve space for signed-in profile, points, audio, and About.
- Restore complete scientific-name text and fetch tournament records independently of visiting Rankings.
- Reserve the desktop Compare medal row when the roster is expanded.
- Remove the duplicate Community heading, restore message scrolling, fit the globe canvas, and expose all statistics without a dropdown.
- Extend Community browser checks to reach the last statistics block and exercise message scrolling.

## 2.21.2 — 2026-09-14

- Restored the recent, polished arcade presentation for Home, Compare, and Community rather than blending it with older archived styling.
- Kept the current routes, crawlable content, responsive image improvements, and Community Map while removing only the oversized circular Compare VS treatment.
- Gave mobile audio and About controls dedicated header slots so they cannot overlap sign-in or profile controls.

## 2.21.1 — 2026-09-14

- Restored the January 28 arcade title-screen hierarchy on Home while retaining crawlable content and the Battle Lab route.
- Returned Compare to a direct arena-first three-bay experience with the roster behind Show Menu.
- Restored a persistent Community HUD/sidebar for discussion and activity, retained the full anonymous location map, and removed the redundant visible Community heading.

## 2.21.0 — 2026-09-14

- Added a dry-run-first evidence release importer with validation, duplicate protection, explicit apply/backup controls, idempotent upserts, post-write verification, backup checksums, and scoped rollback guidance.
- Tightened the evidence contract around release identity, contextual strings, notes length, and declared confidence.
- Made animal profiles resolve only valid latest-per-field evidence and render source/context rows only when reviewed records exist; empty releases retain an explicit unavailable-confidence disclosure.
- Added fixture and browser regressions for valid/invalid imports and zero-record publication safety.

## 2.20.0 — 2026-09-14

- Replaced the stale all-roster data-entry checklist and its unsafe “zero if none” guidance with a structured animal-correction issue form.
- Correction reports now require the exact animal and claim type, current and proposed values, units and biological context, exact source URL/title/publisher/date, rationale, and anti-fabrication attestation.
- Every one of the 225 generated animal profiles links to the correction form with its animal name prefilled; the About page distinguishes public review requests from private email reports.
- Added a repository contract test that verifies the complete intake schema and correction link on every generated animal profile.

## 2.19.0 — 2026-09-14

- Rebuilt `/battle` as a compact ABS game arena with facing animal portraits, in-place selectors, a central run control, probability meter and result actions instead of a disconnected long-form tool.
- Preserved the complete static answer, model explanation, weighted ratings, physical-data disclosure and limitations in crawlable HTML while presenting them through keyboard-accessible Summary, Ratings, Physical Data and Limits panels.
- Added Battle and Tournament to the interactive app’s desktop and mobile navigation, connecting the arena directly to Stats, Compare, Rankings and Community in both directions.
- The battle browser gate now verifies portrait updates, tab visibility, arrow-key tab navigation, the six-destination shell, share/reload/back behavior, mobile overflow, no-JavaScript content and one-viewport desktop presentation.

## 2.18.0 — 2026-09-14

- Added an executable search-contract layer for canonical, robots, sitemap, social-card, structured-data, image-alt and crawlable-link validation across all 234 public URLs.
- Added local and production verification for OAI-SearchBot access, query canonicalization, clean-URL redirects, true 404 responses and reachable public destinations while preserving the independent GPTBot policy.
- The full SEO crawler now parses and validates JSON-LD and checks Open Graph, X/Twitter and image-alt contracts on every sitemap URL instead of checking only status and basic metadata.
- Corrected the homepage Open Graph URL to match its self-canonical URL and reduced the legacy multi-view document from eight H1 elements to one without changing visible route headings.
- Added a production deployment checklist that separates application-level crawler evidence from Search Console, indexing and upstream firewall checks that require external account access.

## 2.17.0 — 2026-09-14

- Added a validated per-field animal evidence contract covering values, ranges, units, explicit missing-value states, measured/estimated basis, confidence, review dates and traceable source metadata.
- Added an additive MongoDB evidence model and an empty versioned evidence manifest. No legacy measurement is silently promoted to reviewed evidence.
- Added a read-only 225-animal evidence audit. It distinguishes positive unreviewed catalogue values from ambiguous zeros, including 55 unresolved legacy bite-force zeros.
- Every static animal profile now publishes its current evidence coverage and warns when displayed physical measurements remain unreviewed, with links to the source policy and battle methodology.
- Documented the required dry-run, backup, idempotent apply verification and release-scoped rollback workflow for future reviewed evidence imports.

## 2.16.0 — 2026-09-14

- Completed the historical backend review reconciliation: all 35 library and 60 API findings now have an explicit current disposition, evidence, or named downstream milestone instead of being treated as a stale failure list.
- Signup now rejects operator-shaped/non-string credentials and invalid email syntax before account lookup or creation, while retaining model validation as a second boundary.
- Community leaderboard progression now uses the authoritative shared XP curve and reports level-100 completion without divide-by-infinity or a drifting duplicate formula.
- Legacy chat records with a missing author now fail deletion authorization safely. Comment and chat schemas enforce non-empty trimmed content.
- Username-change history is pruned to the active seven-day policy window, and duplicate explicit timestamp fields were removed in favor of Mongoose timestamps.
- Added behavioral regressions for the new boundaries and a coverage test that accounts for every numbered historical review finding.

## 2.15.0 — 2026-09-14

- Login and signup attempt budgets now use atomic MongoDB-backed buckets shared across serverless instances, with separate network and normalized-account limits instead of process-local memory.
- Throttled authentication requests stop before account lookup or creation, return a generic response plus `Retry-After`, and successful authentication clears only the account bucket so a valid login cannot reset an attacker's network budget.
- Password login now returns the same failure response for missing accounts, incorrect passwords and Google-only accounts, avoiding account-provider disclosure while retaining a general Google sign-in hint.
- Public profile responses no longer expose internal account identifiers. Authenticated self-profile responses retain the identifier required by existing owner-specific clients.
- Added endpoint-level login/signup throttle, account-disclosure and public-profile privacy regressions, plus deterministic distributed-bucket cleanup coverage.

## 2.14.0 — 2026-09-14

- Added a shared request boundary to every serverless API. Unsafe requests now have route-specific 4–64 KiB application budgets and are rejected before database access or business side effects; Vercel retains its fixed platform payload ceiling.
- Cookie-authenticated mutations require a configured trusted origin, while explicit Bearer clients and intentionally public operations follow explicit allowlists. Browser lifecycle and presence telemetry is same-origin only, and lifecycle notifications now have a distributed abuse budget.
- Public comment, chat and feed responses no longer expose author account IDs, voter ID arrays, deletion metadata or community presence/leaderboard ObjectIds. They return aggregate vote counts plus viewer-specific vote and delete permissions instead.
- Anonymous comments no longer reveal stored usernames or profile animals. Community and rankings interfaces now consume the privacy-safe response contract without losing voting, replies or owner/moderator deletion controls.
- Deleting a comment or chat message now traverses the complete nested reply subtree, preventing unreachable orphan replies. Empty presence heartbeats are handled safely, and comment read failures no longer expose internal database errors.
- Added request-origin, body-budget, response-privacy and recursive-tree regression suites, plus independent security review of the combined boundary.

## 2.13.0 — 2026-09-13

- Added MongoDB-backed rate limits for password-reset requests, community posts and votes, daily animal votes, ranked tournament actions, fight analytics and anonymous visit counting. Limits now work across serverless instances instead of relying on process memory.
- Profile, comment and chat mutations reject malformed, oversized or non-canonical values before database access. Animal and matchup discussion targets must resolve to real canonical animals, and pagination is bounded.
- Community comment/chat votes now update atomically. Daily animal voting uses its unique user/animal/day key with safe concurrent-insert recovery, preventing lost updates and duplicate rows under races.
- Prestige now commits only when level, prestige and XP still match the state the server validated, so a concurrent reward cannot be erased. Tournament quit analytics are derived from the authenticated server-issued session rather than client totals.
- Public comparison and tournament totals are incremented only on accepted server actions. Community statistics no longer substitute fabricated visit, comparison or tournament estimates when persisted totals are absent.
- Added focused mutation, atomic-vote, distributed-limit and prestige regression suites, including duplicate-bucket and concurrent-state-change cases.

## 2.12.0 — 2026-09-13

- Reoriented the homepage around the core question, “Who would win?”, with two keyboard-accessible animal selectors, one simulation action, three popular matchups, and Tournament moved into the secondary navigation.
- The selector becomes usable from the fast 32-animal home response, then hydrates all 225 canonical animals in the background. Submitted choices use stable slugs and open the reproducible `/battle` result.
- Ranked tournaments now require an authenticated, expiring server-issued session and a server-selected roster. Every match must follow the issued bracket and has an idempotent match index, so forged, reordered, replayed, or response-lost submissions cannot inflate results.
- ELO, win/loss, and placement writes are committed atomically only after a complete verified bracket. One unique ranked completion and progression reward is allowed per account per UTC day; guests can continue playing locally without ranked writes.
- Tournament validation derives placements from the bracket rather than trusting client placement fields. Recording failures keep the current match available for a safe retry and show a user-facing error.
- Homepage metadata now describes the transparent matchup experience. Responsive verification covers 320, 390, 768, 1366, and 1440px layouts, full-roster hydration, duplicate-selection errors, and actual battle URL navigation.

## 2.11.0 — 2026-09-13

- New experimental battle-model preview at `/battle`: choose any two of the 225 animals, inspect weighted ratings and physical measurements, and copy a reproducible link with model and data-release versions.
- Public `/methodology` explains the exact formula, editorial weights, low confidence, missing-data policy and known limitations. Model version: `0.1.0-preview`. This analytical rating model does not yet simulate terrain, body-size scaling, humans or groups; it reports no invented simulation count.
- Source-backed wildlife measurements, editorial scores and hypothetical probabilities are distinguished. Legacy zero/unknown physical values are shown as Unknown in the new tool; source records and existing community rankings are unchanged.
- Added battle links to animal profiles and homepage copy. All static navigation destinations now remain available on small screens.
- Search/random APIs reject operator-shaped filters and invalid or excessive pagination/sample sizes before database access; zero stat bounds now work. Malformed authentication cookies fail closed without request crashes.
- Production builds regenerate the sitemap and include the new static pages. Search crawler policy is documented separately from the unchanged training policy.
- Preserved the complete master specification and added an executable milestone plan with acceptance gates, priorities and explicit future work.

## 2.10.0 — Previous release

Arcade presentation, route-specific performance and community/tournament improvements. Historical implementation is recorded in git commit `a7aecb5`.
