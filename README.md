# WatchIndex — The Screening Room (`v Final`)

A private, **\$0/month card-free 24/7 cloud** discovery, filtering, and household logging index for movies, TV series, miniseries, anime, documentaries, shorts, and cross-cutting subcategories.

> **Not a media player / NAS streamer.** WatchIndex strictly indexes rich free metadata and regional watch availability (**default: `IN` / India**).

## Live Deployment (Shared URL Mode)
- **Web App (Cloudflare Pages):** https://watch-index.pages.dev
- **API Worker (Cloudflare Workers):** https://watchindex-api.watchindex-api.workers.dev
- **Shared URL Mode (`PUBLIC_SHARED_MODE = "true"`):** Friends can open the URL with no login/email allowlist. Each browser stores a lightweight `X-Guest-Profile-Id` so theme mode, color palette, `Load Poster Images`, region, lists, and watch logs stay isolated per visitor (`role: 'member'`). Admin sync remains blocked (`403`) for guests.

## Locked Architecture (`Option B`)

| Layer | Technology | Free Tier |
| --- | --- | --- |
| **Frontend** | React 19 + Vite + TypeScript + Tailwind v4 (`apps/web`) | **Cloudflare Pages** (unlimited bandwidth) |
| **API** | Cloudflare Workers + Hono + Zod (`apps/api`) | **100k req/day**, `10 ms` CPU/req (I/O excluded) |
| **Shared Contract** | `FilterAST`, 2-way DSL, 5 contrast-checked palettes, seed catalog (`packages/shared`) | npm workspace |
| **Database** | **Turso** (libSQL / SQLite, single DB w/ FTS5 + `facet_counts`) | **5 GB free**, card-free |
| **Auth Gate** | **Cloudflare Zero Trust Access** (email OTP allowlist) | **Up to 50 invited users free** |
| **Weekly ETL** | Python + **DuckDB** (`services/etl`) on **GitHub Actions** | Sunday `03:00 UTC` + manual dispatch |

## Key Features Included
- **Independent Polarity × Color Palette Theming:** Pair `Dark` / `Light` / `System` independently with **Projector Amber** (default), **Sea-Glass Teal**, **Crimson Velvet**, **Cobalt Slate**, or **Moss & Linen**. Every combination is mathematically tested for **WCAG AA contrast (`>= 4.5:1`)** and persisted per household profile (plus `localStorage` anti-FOUC).
- **Two-Way Power Query DSL:** Filter with clicks or type directly — e.g. `kind:movie genre:comedy,rom-com max:100 lang:en`, `kind:anime imdb>=8.5 -tag:horror`, `dir:"Wong Kar-wai" adult:true`.
- **India (`IN`) Default Region:** Providers (`Netflix`, `Prime Video`, `JioHotstar`, `MUBI`, `Crunchyroll`, `SonyLIV`) and certs (`U`, `U/A`, `A`) default to `IN`, with instant switch to `US` / `UK`.
- **`isAdult = 1` Indexed & Off by Default:** Never dropped during ETL; mainstream `A` / `R` titles always display normally.
- **All Screening Room Views:** Discover (7:5 editorial hero & rails), Explorer (Poster / Compact / Dense Table + 50+ facet workbench + mobile bottom-sheet), Title Detail (auto Film vs Anime Cour & Episode Ledger, spoiler-blurred tags, household log), Compare (up to 4 side-by-side), Lists & Smart Shelves, People & Collaborators, Franchises, and Data Health (8-source Live API Status Strip + Sync Ledger).
- **Archival Plates Only Mode:** Toggle external poster loads off per profile for instant zero-network typographic plates.

## Local Development

```bash
npm install
npm run seed          # creates & seeds gitignored data/dev.sqlite (45 titles + 1 isAdult=1 test record)

# Terminal 1 (Node dev API reading data/dev.sqlite)
npm run dev:node -w @watchindex/api

# Terminal 2 (Vite React app proxying /api -> 127.0.0.1:8787)
npm run dev:web
```

Verify everything locally:
```bash
npm run typecheck
npm test
npm run build
python3 -m unittest services/etl/test_etl.py
```

---

## Step 3–5 Go-Live Runbook (Do These After Merging the PR)

### Step 3 · Bootstrap Your Remote Turso Database
1. Seed the schema, household profiles, smart shelves, and initial 46 titles into Turso (reads `.env` locally — never commits secrets):
   ```bash
   npm run seed:turso -w @watchindex/api
   ```
2. Optional full IMDb import (~450k–550k titles, ~15–25 min on your Mac):
   ```bash
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r services/etl/requirements.txt
   set -a && source .env && set +a
   python3 services/etl/watchindex_etl.py --download-imdb --probe-sources --push-turso --min-votes 1000
   ```

### Step 4 · Deploy API Worker & Frontend to Cloudflare
1. **Deploy Cloudflare Worker (`apps/api`):**
   ```bash
   cd apps/api
   npx wrangler login
   npx wrangler secret put TURSO_DATABASE_URL
   npx wrangler secret put TURSO_AUTH_TOKEN
   npx wrangler secret put ADMIN_EMAILS          # comma-separated household admin emails
   # Optional: npx wrangler secret put GH_DISPATCH_TOKEN (PAT with actions:write)
   npx wrangler deploy
   ```
2. **Deploy Cloudflare Pages (`apps/web`):**
   - Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → Connect `ayushwant/watch-index`.
   - Build command: `npm run build -w @watchindex/shared && npm run build -w @watchindex/web`
   - Output directory: `apps/web/dist`
   - Leave the Pages root directory at the repository root so it picks up `functions/api/[[path]].ts`. The function proxies `/api/*` to the Worker. Set `API_UPSTREAM` in the Pages environment when using a different Worker URL.
3. **Optional invite-only mode with Cloudflare Zero Trust Access (Free ≤ 50 Users):**
   - Cloudflare Dashboard → **Zero Trust** → **Access** → **Applications** → **Add a self-hosted application** pointing to your Pages hostname.
   - Add an **Allow** policy with Email OTP for the household email addresses you invite (Step `1.6`).
   - Configure `CF_ACCESS_TEAM_DOMAIN` (the `*.cloudflareaccess.com` hostname) and `CF_ACCESS_AUD` (the Pages Access application's audience) on the API Worker. Pages forwards the Access assertion and the Worker verifies its signature, issuer, audience, and expiration.
   - After verifying that an invited user can open the Pages site and load their profile, set `PUBLIC_SHARED_MODE` to `false` in `apps/api/wrangler.toml` and deploy. This requires a verified assertion on API routes that access catalog or profile data.

### Step 5 · Enable Weekly GitHub Actions Sync
1. GitHub Repo → **Settings** → **Secrets and variables** → **Actions** → confirm these secrets exist:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
   - `TMDB_API_KEY`
   - `OMDB_API_KEY`
2. Open **Actions** → **Sync WatchIndex Catalog** → **Run workflow** (start with `probe-only` to verify connectivity, then `full-imdb` whenever ready). It runs automatically every **Sunday 03:00 UTC**.

## Attribution & Data Sources
- **IMDb** Non-Commercial Datasets (`datasets.imdbws.com`)
- **TMDB** API & **JustWatch via TMDB** (regional watch availability)
- **AniList** GraphQL, **Fribb/anime-lists** (ODbL), **manami-project/anime-offline-database** (ODbL)
- **TVmaze** (CC BY-SA 4.0) · **Wikidata** (CC0) · **OMDb** · **Kitsu** · **Jikan (MAL)**

*No copyrighted media files, torrents, or scraped streaming links are stored or served.*
