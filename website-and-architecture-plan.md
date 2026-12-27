# WatchIndex — Final Website & Architecture Plan (`v Final`)

> **Status:** **FINALIZED (`Option B` · \$0/month 24/7 Cloud · Card-Free)**  
> **UI Design Source:** [WatchIndex — The Screening Room (Stitch · 13 screens)](https://stitch.google.com/projects/6299582013889979532)  
> **Companion Document:** [Data Sourcing & ETL Plan (`v Final`)](./data-sourcing-plan.md) · HTML views: [Website Plan (HTML)](./website-and-architecture-plan.html) · [Data Sourcing Plan (HTML)](./data-sourcing-plan.html)

---

## 1. Locked Product & Stack Summary

Everything is built together as **one final, cohesive app** (`v Final`) — **no phased compromises**:

| Layer | Final Choice | Free-Tier Allowance & Notes |
| :--- | :--- | :--- |
| **Frontend Hosting** | **Cloudflare Pages** (React 19 + Vite + TypeScript + Tailwind v4 + TanStack Table/Virtual) | Unlimited static bandwidth & requests |
| **API Runtime** | **Cloudflare Workers** + **Hono** (TypeScript) + shared **Zod `FilterAST`** | `100,000 req/day`, `10 ms CPU/req` (DB network I/O wait does NOT count against CPU!) |
| **Database (Single DB)** | **Turso (libSQL / SQLite)** | **`5 GB` free**, hundreds of millions of row reads/mo, **no credit card required** — holds all ~450k–550k titles + `isAdult = 1` + synopses + credits + cours + awards + providers + household state! |
| **Private Auth Gate** | **Cloudflare Zero Trust Access** | **Free up to 50 invited email users** (Google / email OTP login) — maps signed-in email straight to household profile! |
| **Automated Sync** | **GitHub Actions** (Python 3.12 + DuckDB) | Free weekly cron + manual trigger pushing snapshots/deltas into Turso |
| **Defaults** | **Country: `IN`** · **`isAdult = 1`: indexed & toggleable (off by default)** | Indian streaming providers & `U`/`U/A`/`A` certs first; `US`/`UK` switchable; explicit NSFW behind clean toggle / `adult:true` |
| **Non-Goal** | **No NAS / Jellyfin / video streaming** | Strictly a discovery, metadata, filtering & household logging index |

---

## 2. Design System — "The Screening Room" (from Stitch `6299582013889979532`)

An independent repertory cinema's printed programme translated into a crisp, fast digital index:

- **Two Intentional Polarities (Toggle in Top Nav):**
  - **Deep Screening Room (Dark Default):** Ground `#171512`, surfaces `#1E1B18` → `#24201C` → `#2E2924` → `#3A342E`, ink `#F3ECE0`, muted `#BCA7A0`, hairline rule `#3D3630`.
  - **Archival Programme (Light):** Warm paper `#F3ECE0`, surfaces `#EFE7D9` → `#E8DFD0` → `#DFD5C5`, ink `#171512`, burnt-orange text `#A83900`, hairline rule `#C8BCAE`.
- **Sole Primary Signal — Projector Orange (`#FF773F`):** Primary actions (*Refine*, *Pick for tonight*, *Compare*), active selections, focus rings (with `#171512` ink on filled orange buttons).
- **Semantic Status Only:** Watched/Healthy `#6CD4B0` / `#2E7D6B` · Optional/Stale `#F2B05E` / `#A85D00` · Error / Exclude `NOT` `#FFB4AB` / `#BA1A1A`.
- **Typography (Self-Hosted `.woff2`, zero CDN stall):**
  - Display & Film Titles: **`Instrument Serif`** (`64px` / `44px` / `32px` / `24px`)
  - UI, Controls & Synopses: **`Instrument Sans`** (`18px` / `15px` / `14px` / `13px` / `12px`)
  - Telemetry, Scores, Runtimes & DSL: **`Source Code Pro`** (`tabular-nums`)
- **Shape, Elevation & Motion:** Sharp `2px–4px` archival corners (minimal capsules), **zero drop shadows / zero glassmorphism** (1px hairline rules & tonal stepping only), `100ms ease-out` chip/hover, `200ms` drawer enter, `120ms` exit.
- **Artwork Handling:** Fixed `2:3` poster & `16:9` backdrop frames render **lazy TMDB/AniList URLs** with instant **Archival Plate** typographic fallbacks (matching *Werckmeister Harmonies* in Stitch!) whenever uncached, missing, or switched to *Archival Plates Only* mode (`CLS = 0.00`).
- **Terminology:** *Title* · *Household* · *Smart Shelf* · *Cour* · *Source*.

---

## 3. Complete Screen Map (All 13 Finalized Stitch Screens)

| Route | Stitch Screen(s) | Key Capabilities |
| :--- | :--- | :--- |
| **`/`** | *Discover (Dark)* · *Discover (Light)* · *Discover (Mobile + Filter Sheet)* | Asymmetrical **7:5 hero** (editorial spotlight + programme notes + widescreen still + household status), fast global search (`/`), **"Pick for tonight"** (time available + unwatched-by-group → **Refine** into Explorer), mood rails (*Tight Features Under 100m*, *Cozy Anime*, *Midnight Neo-Noir*), **Household Smart Shelves**, **Active Compare Shortlist**, and compact footer **8-Source Live API Status Strip**. |
| **`/browse`** | *Explorer (Poster Grid)* · *Explorer (Compact Thumbnails)* · *Explorer (Dense Table + 50+ Facets)* | 4 quick inline facets (*Format*, *Runtime/Time*, *Household*, *Rating Floor*) + expandable **Advanced 50+ Facet Workbench Drawer** + **2-way synced DSL Bar** + `Undo / Clear` + `Save as Smart Shelf` + 3 preserved view modes (`Poster Grid` / `Compact` / `Dense Table`) + `Surprise Me` random picker + `isAdult = 1` toggle. |
| **`/titles/:uid`** | *Title Detail — Film* | `2:3` poster + synopsis + multi-source ratings (IMDb, Bayesian, Hidden Gem, TMDB, RT/Metacritic), Household status/rating/notes/Add-to-List/Compare, **Availability by Region** (`IN` default via JustWatch/TMDB, `US`/`UK` switchable), clickable Directors/Writers/Composers/DoPs/Cast, Awards & Box Office/ROI, spoiler-revealed weighted tags, franchise link. |
| **`/titles/:uid`** *(auto for anime)* | *Title Detail — Anime (Cour & Episodes)* | Adds Anime Season, Demographic, Source Material, Studio, `AniList Score` & Favourites, cached `MAL` score, **Cour & Episode Ledger** (episode progress per member, JP Sub / EN Dub indicator, total binge time), **AniList Weighted Tags (`min_rank%` + spoiler blur)**, Staff & Voice Cast. |
| **`/compare`** | *Compare (2–4 Titles)* | Sticky-header side-by-side matrix (ratings, Bayesian/Gem, runtime/binge, genres, director/writer, language/cert, awards, streaming in `IN`, Box Office/ROI, individual household scores) with highlighted winners & `Pick for tonight`. |
| **`/lists`** | *Lists & Smart Shelves* | Curated shared household lists (progress bars + poster previews + `+ New List`) & dynamic `FilterAST` **Smart Shelves** (live counts + `Open in Explorer`). |
| **`/people`** | *People & Collaborators* | Searchable directory of directors, writers, composers, cinematographers, actors & studios; career stats; **Frequent Collaborators** AND-chips; filmography grid. |
| **`/franchises`** | *Franchises* | Release vs Chronological order, total runtime/binge duration, household completion progress. |
| **`/admin/sync`** | *Data Health & Sync* | Admin ledger for **all 8 Sources** (`IMDb Local`, `TMDB`, `AniList`, `TVmaze`, `Wikidata`, `Kitsu`, `OMDb`, `Jikan (MAL)`), row counts, sync freshness, DB size vs 5 GB limit, recent sync log, and GitHub Actions dispatch trigger button. |

*(Mobile fix baked in: sticky bottom `Compare / Refine` bar adds matching bottom scroll padding so it never overlaps the last card on short screens.)*

---

## 4. Complete Filter & 2-Way DSL Specification

Every filter supports live facet counts (precomputed when unfiltered, scoped SQL when filtered) and explicit **Include (`ANY` / `ALL`)** and **Exclude (`NOT`)** logic — all synced 2-way between UI controls, visual chips, shareable URL query params, and the top **Power Query DSL** bar:

1. **Format & Two-Axis Category:** `kind` (`movie`, `series`, `miniseries`, `short`, `tv_movie`, `tv_special`, `ova`, `ona`, `music_video`), `category_tags` (`anime`, `western_animation`, `stop_motion`, `cgi_3d`, `documentary`, `docuseries`, `kdrama`, `cdrama`, `jdrama`, `bollywood_indian`, `standup_comedy`, `concert_film`, `anthology`, `arthouse`, `silent_film`, `black_and_white`), airing status, **`include_adult` toggle (`isAdult = 1`, default OFF)**.
2. **Ratings & Derived Quality:** IMDb rating & vote count ranges, TMDB score/votes, AniList score & favourites, cached MAL score, RT Critic % & Metacritic (where enriched), **Bayesian Weighted Score**, **Hidden Gem Score**, Critics-vs-Audience delta, Household Avg rating.
3. **Dates, Era & Commitment:** Exact release date range, year/decade pills, series run span, anime season (`WINTER`/`SPRING`/`SUMMER`/`FALL` + year), movie/episode runtime, **total binge hours**, season & episode counts, recently added.
4. **Genres, Subgenres, Tropes, Vibe & Anime Tags:** ~24 primary genres (`ANY`/`ALL`/`NOT`), curated subgenres (including **`rom-com` alias** mapping to `Comedy + Romance` / keyword!), TMDB keywords, **Vibe & Pacing Spectrum** (`Slow Burn ↔ Relentless` & `Cozy ↔ Bleak`), **AniList weighted tags** (`min_rank%` slider + **spoiler-safe blur toggle**), anime demographics (`Shounen`/`Seinen`/`Shoujo`/`Josei`), source material (`Original`, `Manga`, `Light Novel`, `Novel`, `Video Game`, `True Story`, `Comic`), film movements.
5. **People, Crew & Studios (High-Cardinality `AND` / `OR` / `NOT`):** Director, Screenwriter, Creator/Showrunner, Cast (Lead-only option), Voice Actor, Composer, Cinematographer, Editor, Studio / Anime Studio, TV Network.
6. **Origin, Language, Certs & Locations:** Country of origin, original language (incl. quick `NOT English`), spoken languages, **certification per country (`IN` default: `U`, `U/A`, `A`)**, narrative & filming locations.
7. **Awards, Scale & Relationships:** Award bodies (`Oscar`, `Cannes`, `Venice`, `Berlin`, `BAFTA`, `Emmy`, `Golden Globe` — winner vs nominee), budget / box office / ROI multiplier, color vs B&W, standalone vs franchise.
8. **Streaming (`IN` default) & Household:** Providers by region (`flatrate`/`free`/`rent`/`buy` via JustWatch/TMDB), personal status (`unwatched`/`watching`/`watched`/`plan`/`dropped`/`favorite`), **group consensus filters** (*"Unwatched by Everyone"*, *"Rated ≥ 8 by Member X"*).
9. **Sort & Pickers:** Weighted Score · IMDb · Votes · Hidden Gem · RT % · AniList · Release Date · Shortest / Binge · Box Office / ROI · Recently Added · A–Z · **`Surprise Me`** random pick inside active filters.

**Example DSL Queries (same `FilterAST` engine):**
```text
kind:movie genre:comedy,rom-com max:100 lang:en
kind:anime year:1990..2026 imdb>=8.0 -tag:horror unwatched:all
dir:"Denis Villeneuve" composer:"Hans Zimmer"
kind:movie adult:true lang:en year:2000..2020
```

---

## 5. High-Level Architecture (Option B — 100% Free Cloud)

```mermaid
flowchart LR
    subgraph ETL["GitHub Actions (Weekly Cron + Manual)"]
        SRC["IMDb · TMDB · AniList · Fribb · Manami\nWikidata · TVmaze · OMDb"]
        DUCK["Python 3.12 + DuckDB\n(transform, cap cast, score, FTS5)"]
        SRC --> DUCK
    end

    subgraph CF["Cloudflare Free Tier"]
        ACCESS["Cloudflare Zero Trust Access\n(Invite-only ≤ 50 emails)"]
        PAGES["Cloudflare Pages\nReact 19 + Vite SPA"]
        WORKER["Cloudflare Worker (Hono API)\n/api/v1/* · Shared Zod FilterAST"]
    end

    TURSO[("Turso Free (libSQL / SQLite · 5 GB)\n~450k–550k titles + isAdult=1\nFTS5 + Indexes + User State")]
    IMG["TMDB / AniList Image CDN\n(lazy, Archival Plate fallback)"]
    USERS["You, Friends & Family\n(Phone · Laptop · Tablet · 24/7)"]

    DUCK -->|batched SQL upsert + facet rebuild| TURSO
    USERS <-->|HTTPS + Email OTP/Google Auth| ACCESS
    ACCESS --> PAGES
    ACCESS --> WORKER
    WORKER <-->|indexed SQL + FTS5| TURSO
    PAGES -.->|lazy poster/backdrop URLs| IMG
```

---

## 6. Low-Level Design: Unified Turso Schema & Query Speed Strategy

### Core Tables (Single `turso` Database)
- **Catalog:** `titles` (incl. `is_adult`, `poster_path`, `backdrop_path`, `anilist_cover_url`, `weighted_score`, `hidden_gem_score`, `pacing_score`, `tone_score`, `total_binge_min`, `budget_usd`, `revenue_usd`, `roi_ratio`, `synopsis`), `titles_fts` (**FTS5** virtual table over `primary_title`, `original_title`, `alt_titles`, `director_names`), `people`, `title_credits` (capped top-12 cast + crew), `tags`, `title_tags` (`rank`, `is_spoiler`), `companies`, `title_companies`, `title_certs` (`IN`/`US`/`UK`), `title_providers` (`country`, `provider`, `mode`), `title_awards`, `title_locations`, `anime_cours`, `franchises` / `collection_id`.
- **Fast Facets & Telemetry:** `facet_counts(facet_key, value, include_adult, total)` (precomputed by ETL so initial sidebar counts cost **1 query / < 5 ms**!), `source_health(source, status, latency_ms, record_count, last_sync_at, note)`, `sync_runs`.
- **Household State:** `users` (mapped automatically from Cloudflare Access JWT `email` header!), `user_title_state` (`status`, `rating`, `is_favorite`, `progress_ep`, `notes`, `watched_at`), `lists`, `list_items`, `saved_filters` (`FilterAST` JSON).

### Keeping Turso Queries Fast (~40–250 ms) & Well Inside Free Limits
- **Covering B-tree indexes** on `(is_adult, kind, weighted_score DESC)`, `(is_adult, original_language, release_year)`, `(is_adult, runtime_min)`, `(is_adult, imdb_rating, imdb_votes)`, plus junction indexes `title_tags(tag_id, uid)`, `title_credits(person_id, role, uid)`, `title_providers(country, provider_name, uid)`.
- **Smart facet strategy:** Default/unfiltered sidebar reads precomputed `facet_counts` (**100× fewer row reads!**); filtered queries run scoped `GROUP BY` only for visible/open facet drawers (never scanning all 500k rows blindly!).
- **Strict pagination:** `LIMIT 40` per page, sparse JSON payload (`< 20 KB`), HTTP `Cache-Control` on immutable title details/facets, `AbortController` canceling stale keystrokes.
- **Safety:** Always parameterize SQL via Drizzle/libSQL prepared statements — never interpolate raw DSL strings into SQL.

### REST API Surface (`/api/v1` on Hono Worker)
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/v1/search` | Zod-validated `FilterAST` search (Poster/Compact/Table rows + scoped facets) |
| `GET` | `/api/v1/titles/:uid` | Full detail payload (film or anime cour/episode variant) |
| `POST` | `/api/v1/random` | `Surprise Me` — 1–3 random matches inside active `FilterAST` |
| `GET` | `/api/v1/facets/:field/suggest?q=` | Fast prefix typeahead across people, studios, networks, keywords |
| `GET` | `/api/v1/people/:id` | Filmography, stats & frequent collaborators |
| `GET` | `/api/v1/franchises/:id` | Watch order (release vs chrono) & household progress |
| `PATCH` | `/api/v1/me/titles/:uid` | Watched status, rating, ep progress, favorite, note |
| `CRUD` | `/api/v1/lists` & `/lists/:id/items` | Shared & private household lists |
| `CRUD` | `/api/v1/saved-filters` | Dynamic **Smart Shelves** (`FilterAST` JSON) |
| `GET` | `/api/v1/sources/status` | **8-source Live API Status Strip** telemetry |
| `GET/POST` | `/api/v1/admin/sync` | DB usage vs 5 GB, sync runs, trigger GitHub Actions `workflow_dispatch` (admin email only) |
| `GET` | `/api/v1/health` | Liveness + snapshot version |

---

## 7. Monorepo Structure

```text
watch-index/
├── apps/
│   ├── web/              # React 19 + Vite + Tailwind v4 ("The Screening Room" UI)
│   └── api/              # Cloudflare Workers + Hono REST API (/api/v1/*)
├── packages/
│   └── shared/           # Shared Zod FilterAST, DSL parser/serializer, TS types
├── services/
│   └── etl/              # Python 3.12 + DuckDB ingestion, scoring & Turso loader
└── .github/
    └── workflows/
        └── sync-catalog.yml  # Weekly cron + manual workflow_dispatch ETL
```

---

## 8. Ordered End-to-End Execution Checklist (Setup → Build → Live)

1. **You set up (free, ~15–20 min, no card needed):**
   - **GitHub** repo (private) for the codebase + free Actions ETL
   - **Cloudflare** account (free tier: Pages + Workers + Zero Trust Access up to 50 users)
   - **Turso** account (`turso` CLI or dashboard → create DB `watchindex`, get `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`)
   - **TMDB** free non-commercial API key (required for rich metadata, posters, `IN` streaming providers & certs)
   - **OMDb** free API key *(optional — for Rotten Tomatoes % / Metacritic trickle queue)*
   - List of **invited household emails** for Cloudflare Access (e.g., you + friends/family)
2. **I build the complete `v Final` app in one go:**
   - Monorepo scaffold (`packages/shared`, `apps/api`, `apps/web`, `services/etl`, `.github/workflows/sync-catalog.yml`)
   - Full `The Screening Room` UI (Dark + Warm Paper Light + Mobile, all 13 Stitch screens, `IN` default, `isAdult = 1` toggle, 8-source API strip, Archival Plate fallback, zero NAS/Letterboxd leftovers)
   - Complete Hono Worker API + Turso schema + FTS5 + covering indexes + Cloudflare Access JWT user mapping
   - Complete DuckDB ETL pipeline (`bootstrap`, `sync`, `load-turso`, `verify`, `dry-run` safety checks)
   - Automated unit tests (DSL parser ↔ `FilterAST`, SQL builder safety, survivorship scoring) + browser visual QA
3. **Bootstrap the data into Turso (one-time):**
   - Quick sample seed first (verify entire deployed app live in minutes!)
   - Run IMDb + Fribb + `anime-offline-database` bulk load from your Mac → push to Turso (~450k–550k titles + `isAdult = 1`!)
   - Run TMDB Tier-1 enrichment (resumable overnight) + AniList + Wikidata sweeps → push delta to Turso
4. **Deploy to Cloudflare & lock it private:**
   - `wrangler deploy` for `apps/api` (secrets: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ADMIN_EMAILS`, `GH_DISPATCH_TOKEN`)
   - Deploy `apps/web` to **Cloudflare Pages** (route `/api/*` → Worker)
   - Turn on **Cloudflare Zero Trust Access** allowlisting your invited emails (and optionally link a custom domain if you own one, otherwise free `*.pages.dev`!)
   - Add GitHub Actions secrets (`TURSO_*`, `TMDB_API_KEY`, `OMDB_API_KEY`) and test-fire one manual `sync-catalog.yml` run
5. **Final live smoke check:**
   - Test `kind:movie genre:comedy,rom-com max:100 lang:en`, `adult:true` toggle, `IN` streaming pills, anime cour ledger, `Compare`, `Smart Shelves`, `Surprise Me`, Light/Dark, Mobile, and confirm only invited emails can access it!
