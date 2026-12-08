# Deployment Guide - Animal Battle Stats

> While Vercel is unavailable (December 2026), production runs on the standalone Node host: see [docs/standalone-host.md](docs/standalone-host.md).

This document provides comprehensive instructions for deploying the Animal Battle Stats application with MongoDB backend on Vercel.

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         Vercel                                   │
│  ┌─────────────────┐     ┌─────────────────────────────────┐   │
│  │   Static Files  │     │    Serverless Functions (API)   │   │
│  │  (Astro, dist/) │     │  - /api/animals                 │   │
│  │  - HTML pages   │ ──► │  - /api/animals/[id]            │   │
│  │  - JS/CSS       │     │  - /api/search                  │   │
│  │  - images       │     │  - /api/stats                   │   │
│  └─────────────────┘     │  - /api/random                  │   │
│                          │  - /api/health                  │   │
│                          └──────────────┬──────────────────┘   │
│                                         │                       │
└─────────────────────────────────────────┼───────────────────────┘
                                          │
                                          ▼
                              ┌───────────────────────┐
                              │    MongoDB Atlas      │
                              │   (Cloud Database)    │
                              │                       │
                              │  Collection: animals  │
                              └───────────────────────┘
```

## 📋 Prerequisites

1. **Node.js** (v18.0.0 or higher)
2. **npm** (comes with Node.js)
3. **Git** (for version control)
4. **MongoDB Atlas Account** (free tier works fine)
5. **Vercel Account** (free tier works fine)

## 🚀 Quick Start

### Step 1: Clone and Install Dependencies

```bash
# Clone the repository
git clone https://github.com/RamiNoodle733/animal-battle-stats.git
cd animal-battle-stats

# Install dependencies
npm install
```

### Step 2: Set Up MongoDB Atlas

1. **Create a MongoDB Atlas Account**
   - Go to [MongoDB Atlas](https://cloud.mongodb.com/)
   - Sign up for a free account

2. **Create a Cluster**
   - Click "Build a Cluster"
   - Choose "Shared" (FREE tier)
   - Select your preferred cloud provider and region
   - Click "Create Cluster" (takes 1-3 minutes)

3. **Configure Database Access**
   - Go to "Database Access" in the left sidebar
   - Click "Add New Database User"
   - Create a username and password (save these!)
   - Set privileges to "Read and write to any database"
   - Click "Add User"

4. **Configure Network Access**
   - Go to "Network Access" in the left sidebar
   - Click "Add IP Address"
   - For development: Click "Allow Access from Anywhere" (0.0.0.0/0)
   - For production: Add specific Vercel IP ranges
   - Click "Confirm"

5. **Get Connection String**
   - Go to "Database" and click "Connect"
   - Choose "Connect your application"
   - Copy the connection string
   - Replace `<password>` with your database user password
   - Replace `<database>` with `animal-stats`

   Example:
   ```
   mongodb+srv://myuser:mypassword@cluster0.xxxxx.mongodb.net/animal-stats?retryWrites=true&w=majority
   ```

### Step 3: Configure Environment Variables

1. **Create Local Environment File**
   ```bash
   # Copy the example file
   cp .env.example .env.local
   
   # Edit .env.local and add your credentials
   MONGODB_URI=mongodb+srv://your_username:your_password@cluster.mongodb.net/animal-stats?retryWrites=true&w=majority
   JWT_SECRET=your-secret-key-here
   SITE_ORIGIN=https://animalbattlestats.com
   # Optional: comma-separated exact preview origins that can call credentialed APIs
   VERCEL_PREVIEW_ORIGINS=https://your-preview.vercel.app
   ```

### Step 4: Seed the Database

```bash
# Run the seed script to populate MongoDB with animal data
npm run seed
```

You should see output like:
```
🚀 Starting database seed...
📡 Connecting to MongoDB...
✅ Connected to MongoDB successfully!
📂 Reading animal_stats.json...
✅ Found 200+ animals in JSON file
💾 Seeding database...
   Processed: 200/200
📈 Seed Summary:
   ✅ Created: 200 animals
🎉 Database seeding completed successfully!
```

### Step 5: Test Locally

```bash
# Start local development server
npm run dev

# Or use Vercel CLI
vercel dev
```

Open http://localhost:3000 in your browser.

### Step 6: Deploy to Vercel

#### Option A: Deploy via Vercel Dashboard (Recommended)

1. Go to [Vercel](https://vercel.com/)
2. Sign in with GitHub
3. Click "New Project"
4. Import your GitHub repository
5. Configure Environment Variables:
   - Add `MONGODB_URI` with your connection string
6. Click "Deploy"

#### Option B: Deploy via CLI

```bash
# Install Vercel CLI
npm i -g vercel

# Login to Vercel
vercel login

# Deploy
vercel

# For production deployment
vercel --prod
```

**Important:** Add environment variable in Vercel:
```bash
vercel env add MONGODB_URI
```

## 📡 API Endpoints

Once deployed, you'll have access to these API endpoints:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/animals` | GET | Get all animals (with filters) |
| `/api/animals` | POST | Create a new animal |
| `/api/animals/[id]` | GET | Get a single animal by ID or name |
| `/api/animals/[id]` | PUT | Update an animal |
| `/api/animals/[id]` | DELETE | Delete an animal |
| `/api/search` | GET/POST | Advanced search with filters |
| `/api/random` | GET | Get random animal(s) |
| `/api/stats` | GET | Get database statistics |
| `/api/health` | GET | Health check endpoint |

### Query Parameters for `/api/animals`

| Parameter | Type | Description |
|-----------|------|-------------|
| `search` | string | Text search across name, scientific_name, description |
| `type` | string | Filter by animal type (Mammal, Bird, Reptile, etc.) |
| `class` | string | Filter by combat class (Tank, Hunter, etc.) |
| `size` | string | Filter by size (Tiny, Small, Medium, Large, Colossal) |
| `biome` | string | Filter by habitat |
| `sort` | string | Sort field (name, attack, defense, agility, stamina, intelligence, special, total) |
| `order` | string | Sort order (asc, desc) |
| `limit` | number | Number of results (default: 500) |
| `skip` | number | Pagination offset |

### Example API Calls

```bash
# Get all animals
curl https://animalbattlestats.com/api/animals

# Search for animals
curl https://animalbattlestats.com/api/animals?search=lion

# Filter by type and sort
curl https://animalbattlestats.com/api/animals?type=Mammal&sort=attack&order=desc

# Get a specific animal
curl https://animalbattlestats.com/api/animals/African%20Lion

# Get random animal
curl https://animalbattlestats.com/api/random

# Get 2 random animals
curl https://animalbattlestats.com/api/random?count=2

# Health check
curl https://animalbattlestats.com/api/health
```

## 🔧 Configuration Files

### `vercel.json`

Configures Vercel deployment:
- API routes handling
- CORS headers
- Function timeouts
- Environment variables

### `package.json`

Defines:
- Project metadata
- Dependencies (MongoDB, Mongoose)
- npm scripts (dev, seed)

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret key for JWT authentication |
| `SITE_ORIGIN` | Yes | Canonical browser origin allowed for credentialed/auth APIs (for example, `https://animalbattlestats.com`) |
| `CORS_ALLOWED_ORIGINS` | No | Comma-separated additional exact origins allowed for credentialed APIs |
| `VERCEL_PREVIEW_ORIGINS` | No | Comma-separated exact Vercel preview origins allowed for credentialed APIs |
| `ALLOW_VERCEL_PREVIEW_ORIGINS` | No | Set to `true` only when every `*.vercel.app` preview for this project should be allowed |
| `NODE_ENV` | No | Environment (development/production) |
| `DISCORD_WEBHOOK_URL` | No | Discord channel webhook for the site activity feed (visits, sign-ups, votes, comments, tournaments) |
| `SLACK_WEBHOOK_URL` | No | Slack incoming webhook (`https://hooks.slack.com/services/...`) that receives the same activity feed |
| `CRON_SECRET` | No | Authorizes the daily `/api/cron/discord-retry` job that retries failed Discord and Slack deliveries. Without it Vercel's daily call is refused (401) |
| `EMAIL_WEBHOOK_URL` | No | Where email goes (verification links, password resets, notifications), as JSON `{ from, to, subject, text, html, headers }`. Resend's API (`https://api.resend.com/emails`) takes it as it is. Without it nothing is emailed, and Forgot password says so instead of promising a link |
| `EMAIL_WEBHOOK_TOKEN` | No | Sent as `Authorization: Bearer <token>` with each email (for Resend, an API key that can send) |
| `EMAIL_FROM` | No | The sender (default `Animal Battle Stats <no-reply@animalbattlestats.com>`); its domain must be verified with the email service |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | Google OAuth web client. With both, turns on Continue with Google and Google linking (see below) |
| `APP_URL` | No | Overrides the base URL for email and sign-in links (production defaults to the project's production domain) |
| `ROBLOX_CLIENT_ID` | No | Roblox OAuth 2.0 app client ID. With the secret, turns on Continue with Roblox and Connect Roblox (see below) |
| `ROBLOX_CLIENT_SECRET` | No | Roblox OAuth 2.0 app secret |
| `ROBLOX_REDIRECT_URI` | No | Overrides the Roblox redirect URL (default `<site>/api/auth?action=roblox-callback`) |
| `ROBLOX_OPEN_CLOUD_KEY` | No | Open Cloud API key for the game's universe, read only: ordered DataStores (the leaderboards) and the standard DataStore `ABS_Players_v2` (each linked player's save; see "Game progress on the site" below) |
| `ROBLOX_UNIVERSE_ID` / `ROBLOX_PLACE_ID` | No | Override the ids in `data/roblox-game.json` |

### Google sign-in (Continue with Google)

1. In Google Cloud Console (APIs & Services), set up the OAuth consent screen: external, app name
   Animal Battle Stats, the support email, authorized domain `animalbattlestats.com`, scopes
   `openid`, `email` and `profile` only (no verification needed for these), then **Publish app**.
2. Create an **OAuth client ID** of type *Web application* with the redirect URI
   `https://animalbattlestats.com/api/auth?action=google-callback`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel and redeploy. The Google buttons stay
   hidden until both are set (`/api/auth?action=providers`).

### Email (verification and password resets)

With [Resend](https://resend.com): add and verify `animalbattlestats.com` (the DNS records it lists),
create an API key with sending access, then set `EMAIL_WEBHOOK_URL=https://api.resend.com/emails`
and `EMAIL_WEBHOOK_TOKEN=<the key>` in Vercel and redeploy. Any other service works through a small
relay that accepts the same JSON.

### Roblox sign-in (Continue with Roblox / Connect Roblox)

Players can sign in with Roblox or connect Roblox to an existing account. The site
uses Roblox OAuth 2.0 (authorization code flow with PKCE, scopes `openid profile`),
so it only ever receives the player's Roblox user id, username and display name.
The Roblox sign-in buttons and the Connect section stay hidden until both variables below are set.

1. On https://create.roblox.com/dashboard/credentials open **OAuth 2.0 Apps** and
   create an app (registering one needs an ID-verified Roblox account).
2. Add the redirect URL `https://animalbattlestats.com/api/auth?action=roblox-callback`
   (add a preview or `http://localhost:3000/...` URL too if you test there) and the
   scopes `openid` and `profile`.
3. Set `ROBLOX_CLIENT_ID` and `ROBLOX_CLIENT_SECRET` in Vercel and redeploy.
4. Until Roblox reviews the app it runs in private mode (10 users), which is enough to
   test. To open it to everyone, submit it for review; Roblox asks for a privacy
   policy URL, a terms of service URL, a short demo video of the sign-in and a thumbnail.

A first Roblox sign-in creates an account named after the Roblox player. Roblox shares
no email, so these accounts have none (no email sign-in, reset or notifications) until
Google is linked. Linking stores the Roblox user id as a sign-in provider, so one
Roblox account can belong to only one site account.

### BattlePoints, quests and the Season Pass (the site economy)

The site pays **BattlePoints** (stored as `battlePoints`), XP and Season Pass XP the way the
Roblox game pays its coins. Every number is in `lib/economy.js`; every payout goes through `lib/rewards.js` in a
MongoDB transaction with a unique `RewardClaim`, so nothing can be paid twice.

- **Paid actions**, each up to a daily cap (then they still count for quests): calling a fight
  on Versus (+10, plus a bonus for a right call that grows with the streak), voting on an animal,
  commenting or replying, and a ranked tournament.
- **Fight calls**: the player picks a winner, then watches the fight. Fights are not left to
  chance: the side the model's odds favour always wins (`outcome` in `js/battle-engine.js`), and a
  50-50 matchup is a draw, which can't be called. Calls close on a matchup once its odds were shown.
- **Daily reward**: a 7-day ladder on the UTC day with a weekly streak shield.
- **Daily quests**: three a day, the same for everyone, and a chest for finishing all three.
- **Season 1 Pass**: 30 free tiers (the game's season and end date, 2026-12-01).
- **Looks**: profile card frames and titles, bought with BattlePoints or earned. Looks only.

The site and the game keep separate wallets: Roblox does not allow in-game rewards for things
done off the platform, so site BattlePoints never pay out in the game. Game codes on `/roblox` are
public, as Roblox requires.

### The Roblox game page (`/roblox`)

Everything is in `data/roblox-game.json`. Its words (`pitch`, `features`, the video titles)
describe the game that is live, after the game repo's `docs/STORE_PAGE.md`. The game's animal count
is never typed: it is the length of the newest export's ids (`data/roblox-matchups.json`, below).

- `status`: `"live"` shows the Play on Roblox buttons (they open the game on Roblox),
  live player numbers, and the game's Roblox icon and screenshots.
  Anything else shows the page as coming soon. The production build also asks Roblox
  (`scripts/roblox/game-public.js`): while the game is private or in review, every page says
  coming soon instead of linking to Roblox's "unavailable" page. Once Roblox shows the game,
  `/roblox` switches to live by itself and the next deploy switches every other page.
- `trailer` and each entry in `videos` (the Gameplay grid; the first one is shown big)
  take either `youtubeId`, the 11-character id after `watch?v=` (plays when clicked,
  with sound), or `src`, a video file (muted, loops while on screen). `poster` is an
  optional image. With neither, the slot says "Video pending". `animal` picks the
  placeholder art and `title` is the caption.
- Video files go in `images/roblox/` (MP4 or WebM, 16:9, a few MB each: they are
  deployed with the site and cached for a year, so give a new file a new name).
  Use YouTube for anything long.
- `screenshots`: `[{ "src": "/images/roblox/<file>.webp", "alt": "..." }]`, in
  `images/roblox/`, shown in order: the first fills the stage and every one is a thumbnail under
  it. **The six slots for the new game's pictures:**
  - Each picture is 16:9. Give 1920x1080 WebP (the stage draws up to about 1400 by 790 on a wide
    screen and 1280 by 720 by default; the thumbnails are 320 by 180).
  - Keep each under about 400 KB, and give each its own alt text.
  - Give a new picture a new file name, because images are cached for a year.
- `robloxThumbnails`: without screenshots of its own, the page can show the game's thumbnails from
  its Roblox page. It is `false` while that page still shows the old game's pictures (the walled
  city, the old battle screen). Set it to `true` once the Roblox page has the new ones, or add
  them under `screenshots`.
- `codesInGame` and `codes`: the Codes tab, shown only while the game redeems codes. The game since
  2026-11-12 has no Settings > Codes, so `codesInGame` is `false` and the tab is hidden. The list of
  codes itself would come from the game's export (`data/roblox-game-data.json`, below). `codes`
  words a code's reward; without it, the reward is described from what the code gives.
- The PLAY buttons link to `roblox.com/games/start?placeId=...&launchData=site`. Since the
  2026-11-12 overhaul, the game reads launch data only for matchup links (below). `site` gives
  nothing, so the old join gift for website players is gone.
- The old game's leaderboards (`ABS_LB_*`) and its This week tab (Weekly Cup, Family of the Week,
  timed events) stopped with it and are not shown. The new game's boards (`ABS_Board_*_f2`: fans,
  the week's trial, the Hall) are not read yet.

### Matchup links (Play this matchup in Roblox)

Every Who Would Win screen (`/compare` and `/compare/<a>-vs-<b>`) has a **Play this matchup in Roblox** button, and the
home's **Today's matchup** tile carries the same button. It opens the game on that one fight, with the visitor fighting
as the first animal (the format is the game repo's `docs/MATCHUP_LINKS.md`):

    https://www.roblox.com/games/start?placeId=118592355937726&launchData=m%3D<first>~<second>

- It shows only while the game is live (like every PLAY button above), for one animal against one, and only when the
  game has both animals. Otherwise it keeps its place, hidden, so nothing on the page moves when it shows. It is not
  drawn on the Human's pages. On a phone, Roblox hands the link to the Roblox app.
- Today's matchup is the pair the game's own stage shows that day. Day `d` is `floor(unix seconds / 86400)`, and its pair
  is `pairs[(d * step) % pairs.length]`. The page computes it, so it is right every day without a deploy.
- What the button needs from the game is in `data/roblox-matchups.json`: the animal ids a link may name, the famous
  pairs, and the daily rule's step. Refresh it whenever the game's animals or famous pairs change:

```bash
# in the game repo (Lune is pinned in rokit.toml)
lune run tools/export-site-data.luau
# in this repo
node scripts/roblox/import-matchups.js <path to the game repo>
```

  The import refuses an id that is not a site animal, and a place that is not the one in `data/roblox-game.json`. It is
  separate from `import-game-data.js`, so it does not wait on the save read below.

### Game progress on the site (the Roblox link)

A player who connects their Roblox account gets their game progress on the site: the profile's
Roblox tab (and their public profile) shows their trainer card, and every animal they have in the
game joins their card collection. The site reads each linked player's save straight from the game's
DataStore, read only; nothing in the game changes.

1. In Creator Hub, open **Open Cloud > API Keys**, edit the key in `ROBLOX_OPEN_CLOUD_KEY` (or make
   one), and add the **DataStore** permission for the game's experience with **Read Entry**
   (`universe-datastores.objects:read`) for the data store `ABS_Players_v2`. Keep the ordered
   DataStore read it already has for the leaderboards. No write permission is needed.
2. Redeploy. Community > World stats > Events > Settings > **Roblox game link** says whether saves
   can be read and how many players are linked.

How it works: `lib/roblox-save.js` reads `ABS_Players_v2` entry `u<robloxUserId>` (the game's
DataService) and turns it into a trainer card; `lib/roblox-sync.js` reads it at most once a minute
for your own pages and once every 30 minutes for someone else's, keeps the card on the user
(`robloxGame`), and adds the game's animals to their collection (`from: 'roblox'`, one feed post,
`roblox_cards`). A player in a server right now shows as **Playing now** (the save's session lock was
refreshed in the last 4 minutes).

What each save field means comes from the game's own code: `data/roblox-game-data.json` (animals,
islands, trophies, levels, looks, codes, the weekly schedule and timed events). When the game's
configs change, export and import it again:

```bash
# in animal-battle-stats-roblox (Lune is pinned in rokit.toml)
lune run tools/export-site-data.luau
# in this repo
node scripts/roblox/import-game-data.js ../animal-battle-stats-roblox
```

Roblox's rules decide the direction: progress flows from the game to the site, never back.
In-game rewards for things done off Roblox are only allowed as public promos (codes anyone can use),
so nothing on the site gives anything in the game.

### Site activity feed (Discord) and Community stats

- Every page view posts a `site_visit` (page, place, device, where the visitor came from, and
  how many pages into the visit it is), like the old site. The first page of a visit also
  counts toward the Site visits total. Limits per visitor (or signed-in player): 120 page views
  and 20 exits or log-outs per 30 minutes. Discord is posted from the saved event, and failed
  posts are retried by the daily cron.
- Comments deleted, level-ups and prestige also post.
- "Online now" comes from a heartbeat every 45 seconds from each open tab, stored in the
  `presence` collection with a 2-minute TTL index (created automatically).
- Community → World stats shows the numbers; its Events tab (the site owner, `role: admin`,
  only) has three views:
  - **Live**: who is on the site and on which page, the last 24 hours in numbers, the most
    viewed pages, where visitors came from this week, active players and the Discord backlog.
  - **Events**: every event in words ("Guest a1b2c3 landed on Cassowary from google.com"),
    filterable by type, player, page, Discord status or one visitor, each opening to its full
    details, with a retry for failed Discord posts.
  - **Settings**: accounts that are not tracked (RamiNoodle733 by default; nothing they do is
    stored or posted, and their stored events can be deleted), "Don't track this browser", and
    which events are posted to Discord (page views every time, only the first page of a visit,
    or never; any other type on or off). Saved in the `sitesettings` collection
    (`lib/tracking-settings.js`), so no deploy is needed.
- Page views are named for people (`lib/page-labels.js`): "African Lion vs Siberian Tiger",
  "Versus: 10 Humans vs Gorilla". A landing says whether the visitor has been before, and
  leaving lists the pages of the visit.

### Selling BattlePoints (Stripe, not live)

A Stripe checkout for BattlePoints packs was built in commit `c59251f8` (packs, Checkout,
signed webhook, idempotent grants, refunds) and removed in `3f7783ec` because the Vercel Hobby
plan allows 12 serverless functions and the site uses all 12. Before bringing it back:

- Vercel's Hobby plan is for non-commercial use; taking payments needs the Pro plan (which also
  lifts the function limit). Or fold the endpoints into an existing `api/` file as actions.
- Bought BattlePoints must stay on the site. Roblox does not allow selling in-game items or
  currency outside Roblox, so nothing bought here may unlock anything in the game, and the game
  should not send players to the site to buy.
- Most players are young: plan for parental consent, refunds and chargebacks.
- Environment: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_BASE_URL`.

## 🛠️ Development

### Project Structure

```
animal-stats/
├── api/                    # Serverless API functions
│   ├── animals.js          # GET all, POST new animal
│   ├── animals/
│   │   └── [id].js         # GET, PUT, DELETE by ID
│   ├── health.js           # Health check
│   ├── random.js           # Random animal(s)
│   ├── search.js           # Advanced search
│   └── stats.js            # Database statistics
├── lib/                    # Shared utilities
│   ├── mongodb.js          # Database connection
│   └── models/
│       └── Animal.js       # Mongoose model
├── scripts/                # Utility scripts
│   ├── build-production.js # Production build (dist/)
│   └── seed-database.js    # Database seeder
├── astro/                  # Frontend: Astro pages, components, client scripts, styles
├── animal_stats.json       # Source data (JSON)
├── package.json            # Node.js config
├── vercel.json             # Vercel config
├── .env.example            # Environment template
└── .gitignore              # Git ignore rules
```

### Local Development Commands

```bash
# Install dependencies
npm install

# Run local development server
npm run dev

# Seed database
npm run seed
```

## 🔒 Security Best Practices

1. **Never commit `.env.local`** - It contains your database credentials
2. **Use environment variables** - Store secrets in Vercel dashboard
3. **Restrict MongoDB IP access** - In production, whitelist Vercel IPs
4. **Use read-only user** - For public endpoints, create a read-only database user

## 🐛 Troubleshooting

### Common Issues

**1. "MONGODB_URI is not defined"**
- Ensure `.env.local` exists with correct variable
- In Vercel, check Environment Variables in project settings

**2. "MongoNetworkError: connection timed out"**
- Check MongoDB Atlas Network Access settings
- Ensure 0.0.0.0/0 is whitelisted (for development)

**3. "Cannot find module 'mongoose'"**
- Run `npm install` to install dependencies

**4. API returns empty data**
- Run `npm run seed` to populate database
- Check MongoDB Atlas for data

**5. CORS errors**
- API endpoints have CORS headers configured in `vercel.json`
- Check browser console for specific errors

### Debug Mode

Add console logs to API functions:
```javascript
console.log('Request received:', req.method, req.url);
console.log('Query params:', req.query);
```

View logs in Vercel Dashboard → Functions → Logs

## 📊 Monitoring

### Vercel Dashboard
- View deployments and build logs
- Monitor function invocations
- Check error rates

### MongoDB Atlas
- Monitor database operations
- View slow queries
- Set up alerts

## 🔄 Updating Data

### Add New Animal via API

```bash
curl -X POST https://animalbattlestats.com/api/animals \
  -H "Content-Type: application/json" \
  -d '{
    "name": "New Animal",
    "scientific_name": "Species name",
    "type": "Mammal",
    "attack": 50,
    "defense": 50,
    "agility": 50,
    "stamina": 50,
    "intelligence": 50,
    "special_attack": 50
  }'
```

### Update Existing Animal

```bash
curl -X PUT https://animalbattlestats.com/api/animals/New%20Animal \
  -H "Content-Type: application/json" \
  -d '{
    "attack": 75,
    "description": "Updated description"
  }'
```

### Re-seed Database

If you update `animal_stats.json`:
```bash
npm run seed
```

This will update existing animals and add new ones.

## 📝 License

MIT License - See LICENSE file for details.

---

**Questions?** Open an issue on GitHub or check the README.md for more information.
