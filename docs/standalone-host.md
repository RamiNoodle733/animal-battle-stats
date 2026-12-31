# Standalone host (Render) while Vercel is unavailable

Vercel disabled the Hobby team on 2026-12-07 (Active CPU over the 4 h allowance;
usage resets 2027-01-03). This runs the same site, with accounts, voting and
Community Talk on the existing MongoDB Atlas database, from one Node process on
Render's free tier.

## How it works

- `server/standalone.js` serves `dist/` and the unchanged `api/` handlers, following
  `vercel.json`: redirects, clean URLs, files before rewrites, headers, 404 page,
  4.5 MB body limit, and the daily `/api/cron/geolocation-repair` run in-process.
- Photos and trailers (`/images/*`) are redirected to the GitHub Pages copy
  (`https://raminoodle733.github.io/animal-battle-stats/images/...`). Render's free
  workspace includes 5 GB/month of outbound traffic and stops free services for the
  rest of the month when it runs out, so media must not be served from Render.
- Client-sent `X-Forwarded-For` / `X-Vercel-*` headers are replaced with the address
  from `cf-connecting-ip` before any handler sees them (rate limits, visitor hashes).
- `.github/workflows/abs-render-deploy.yml` builds the site, packages it
  (`scripts/render/package-render.js`), smoke-tests it (`scripts/render/smoke-bundle.js`)
  and force-pushes the bundle to the `render-deploy` branch. Render deploys that
  branch on every push. The bundle's `vercel.json` disables Vercel deployments of it.

GitHub caches the resized photos, battle cards and size comparisons. Only
`security.yml` saves them, after a push to `main`. Browser checks and releases reuse
them when the inputs match. Deleting the cache entries on GitHub only makes
the next build slower.

## Behind the Cloudflare edge (built, not live)

`cloudflare-edge.md` describes putting Cloudflare's free plan in front: it serves the
pages and pictures, and this host only answers the API. For that this host takes one
more variable, `ABS_EDGE_SECRET` (32 characters or more, the same value the Worker
holds). With it, a request that carries the secret is trusted to say who the visitor
is. Without it nothing changes. `/healthz?edge=1` shows whether a caller was accepted.

## Pictures after a release

The battle cards (`/images/cards/*`) and the link previews (`/images/og/*`) are drawn by
the build and show ranks, tiers, power and win chances. On this host they are not in
the bundle: they come from the GitHub Pages copy, which the workflow
`.github/workflows/abs-readonly-pages.yml` on branch `abs-readonly-pages` builds from
one pinned commit. After a release that changes animals, ratings or matchup pages, set
that workflow's `ref` and `VERCEL_GIT_COMMIT_SHA` to the released commit and push the
branch. Until then the pages show the new numbers next to the old pictures, and new
matchup pages have no preview picture.

## One-time owner setup

1. Sign up at render.com with GitHub (Hobby workspace, no card). Grant the Render
   GitHub app access to `RamiNoodle733/animal-battle-stats`.
2. New > Blueprint > pick the repo, branch `render-deploy`. It reads `render.yaml`
   (free plan, Virginia). Enter `MONGODB_URI` and `JWT_SECRET` (same values as
   Vercel production, so existing sessions and data carry over).
3. Service > Environment > Add > Import from .env: paste the other Vercel
   production variables (OAuth client IDs/secrets and redirect URIs, email webhook,
   `CRON_SECRET`, `ACTIVITY_HASH_SECRET`,
   `UNSUBSCRIBE_SECRET`, `ABS_OWNER_USER_IDS`, Roblox keys...). Never paste them in chat.
4. MongoDB Atlas > Network Access: if `0.0.0.0/0` is listed (usual for Vercel),
   nothing to do. Otherwise add the Render service's outbound ranges (service >
   Connect > Outbound).

## Staging checks (on `https://<service>.onrender.com`)

- `node scripts/render/smoke-bundle.js --url https://<service>.onrender.com`
- `/version.json` shows the expected version and commit.
- `/healthz?headers=1` (only answers on the onrender.com host): `clientAddress` is
  your real IP even when sending a forged `CF-Connecting-IP`/`X-Forwarded-For`.
- `/api/rankings`, `/api/community?...`: data from Atlas appears.
- OAuth and email links point at `https://animalbattlestats.com`, so they are checked
  after the DNS change.

## DNS cutover (Namecheap > Advanced DNS) — owner approval required

Current records (captured 2026-12-08):

| Host | Type  | Value                                   | TTL     |
|------|-------|-----------------------------------------|---------|
| @    | A     | 216.198.79.1                            | 30 min  |
| www  | CNAME | c23eea13a97d55bd.vercel-dns-017.com.    | 30 min  |
| @    | MX    | eforward1-5.registrar-servers.com (email forwarding) | — |
| @    | TXT   | google-site-verification=..., v=spf1 include:spf.efwd.registrar-servers.com ~all | — |

Change only the two web records (leave MX, TXT, nameservers and email forwarding):

| Host | Type  | New value                         |
|------|-------|-----------------------------------|
| @    | A     | 216.24.57.1 (Render)              |
| www  | CNAME | `<service>.onrender.com`          |

Add `animalbattlestats.com` (Render adds `www` as a redirect) under the service's
Custom Domains first, then edit DNS, then press Verify; Render issues TLS.

Rollback: set the two records back to the values in the first table.

### What was done (2026-12-08)

- Service `animal-battle-stats` (`https://animal-battle-stats.onrender.com`), Render
  Blueprint from `render.yaml`, branch `render-deploy`.
- Namecheap: `@ A 216.198.79.1` became `@ A 216.24.57.1`; `www CNAME
  c23eea13a97d55bd.vercel-dns-017.com.` became `www CNAME animal-battle-stats.onrender.com.`
  (both Automatic TTL). MX/email forwarding, SPF and Google TXT, the `rsend.send` and
  `send.send` CNAMEs and the nameservers were left as they were.
- Render environment holds `MONGODB_URI` and `JWT_SECRET` (copied from Vercel). Vercel
  marks the OAuth and email variables Sensitive, so their values cannot be read back;
  until they are entered in Render, Google/GitHub/Roblox sign-in, emails and the
  Roblox game-progress panel are off. Get new values from each provider:

  | Variables | Where |
  |-----------|-------|
  | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Auth Platform > Clients > the ABS web client (add a new secret) |
  | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub > Settings > Developer settings > OAuth Apps > Animal Battle Stats > Generate a new client secret |
  | `ROBLOX_CLIENT_ID`, `ROBLOX_CLIENT_SECRET` | Creator Hub > Credentials > OAuth apps > the ABS app (regenerate secret) |
  | `ROBLOX_OPEN_CLOUD_KEY` | Creator Hub > Open Cloud > API Keys (new read-only key, same scopes) |
  | `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_TOKEN`, `EMAIL_FROM` | Resend > API Keys (new sending key); URL `https://api.resend.com/emails` |

  Callbacks stay `https://animalbattlestats.com/api/auth?action=<provider>-callback`, so
  nothing else changes at the providers. Google and GitHub keep the old secret working
  next to a new one; where a provider retires the old one (Roblox regenerate, a deleted
  Resend key), put the new value in Vercel too before switching back.

## Back to Vercel after the reset (2027-01-03)

Merge the CPU fixes (PR #29) into `main`, let Vercel deploy, confirm the Vercel
deployment works on its own URL, then restore the two original DNS records. Suspend
the Render service afterwards so it does not keep using the shared database.
