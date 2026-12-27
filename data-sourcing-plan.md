# WatchIndex — Final Data Sourcing & ETL Pipeline Plan (`v Final`)

> **Status:** **FINALIZED (`Option B` · \$0/month 24/7 Cloud · Card-Free)**  
> **UI Design Source:** [WatchIndex — The Screening Room (Stitch · 13 screens)](https://stitch.google.com/projects/6299582013889979532)  
> **Companion Document:** [Website & Architecture Plan (`v Final`)](./website-and-architecture-plan.md) · HTML views: [Data Sourcing Plan (HTML)](./data-sourcing-plan.html) · [Website Plan (HTML)](./website-and-architecture-plan.html)

---

## 1. Locked Decisions & Constraints

| Decision | Final Choice | Why |
| :--- | :--- | :--- |
| **Budget** | **\$0 / month** (no credit card required) | Cloudflare Pages + Workers + Access + Turso Free + GitHub Actions Free + free data sources only. |
| **Hosting Model** | **Option B — 100% Cloud Serverless** | 24/7 access for invited friends & family worldwide, no home PC left running, no Typesense RAM daemon, no R2 card requirement. |
| **Single Database** | **Turso (libSQL / SQLite · 5 GB Free)** | Holds the **entire catalog (~450k–550k titles + `isAdult = 1`)** plus synopses, credits, anime cours, awards, providers, AND household user state in ONE database. |
| **Access & Licensing** | **Private behind Cloudflare Zero Trust Access (≤ 50 users free)** | Keeps IMDb non-commercial & TMDB free terms clean — invite-only email OTP / Google login, zero public exposure. |
| **Default Country** | **`IN` (India)** | Default streaming providers (Netflix, Prime Video, JioHotstar, MUBI, Crunchyroll, SonyLIV, Zee5, etc.) & certifications (`U`, `U/A`, `A`). `US` / `UK` remain selectable in the switcher. |
| **Adult Titles (`isAdult = 1`)** | **Indexed & Available (OFF by default)** | Never dropped during ETL. Hidden from default browsing until toggled on in Filters or via DSL `adult:true`. Mature `A` / `R` / `18+` mainstream titles (`isAdult = 0`) always appear normally. |
| **Scope Non-Goal** | **Discovery & Logging Index Only** | No local NAS scanning, Jellyfin integration, transcoding, or video playback. All `"Local NAS"` / `"Letterboxd"` Stitch placeholder labels are replaced with our real free sources. |
| **Artwork Strategy** | **Lazy TMDB/AniList URLs + Archival Plate Fallback** | Store relative `poster_path`, `backdrop_path`, `anilist_cover_url` strings only. Render crisp `2:3` / `16:9` **Archival Plate** typographic placeholders whenever uncached, missing, or when the user enables **Archival Plates Only** mode. |

---

## 2. Final Free Multi-Source Stack (All 8 Status-Strip Sources + Offline Bridges)

| # | Source | Role in WatchIndex | Access & Rate Limit | License | Sync Cadence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **IMDb Non-Commercial Datasets** (`datasets.imdbws.com`) | **Backbone & Ratings** — canonical `tconst`, `isAdult`, ratings/votes, years, runtimes, directors/writers/principals, AKAs, episode rollups | 7 `.tsv.gz` downloads · No auth · No rate limit | Free · Personal / Non-Commercial | Weekly (Sun 03:00 UTC via GitHub Actions) |
| **2** | **TMDB API + Daily ID Exports** (`api.themoviedb.org`, `files.tmdb.org`) | **Rich Metadata Spine** — exact release dates, synopses, keywords/subgenres, per-country certs (`IN`/`US`/`UK`), languages, countries, studios, networks, budget/revenue, collections, watch providers (via JustWatch), `poster_path` & `backdrop_path` | Daily `.json.gz` ID exports + free API key (`append_to_response`, throttled to **15–20 req/s**) | Free · Non-Commercial (TMDB logo + notice + JustWatch credit) | Weekly `/changes` delta (+ daily optional workflow) |
| **3** | **AniList GraphQL API** (`graphql.anilist.co`) | **Deep Anime Metadata** — format (`TV`/`MOVIE`/`OVA`/`ONA`/`SPECIAL`/`MUSIC`), season, demographic, source material, Japanese studios, **weighted tags (`rank` 0–100%) + spoiler flags**, cours/relations, score/favourites | Keyless GraphQL · **30–90 req/min** (obey `Retry-After`) | Free · Non-Commercial | Weekly airing delta + monthly full sweep |
| **4** | **Anime Offline Database** (`manami-project`) | **Unified Anime Snapshot** — offline titles, synonyms, episode counts, status, tags, cross-links | Static JSON release · No rate limit | **ODbL v1.0** | Weekly |
| **5** | **Fribb/anime-lists** (`github.com/Fribb/anime-lists`) | **Zero-Fuzzy Anime ID Bridge** — maps `anilist_id` / `mal_id` / `anidb_id` / `kitsu_id` ↔ `tmdb_id` / `imdb_id` / `tvdb_id` | Static JSON + prebuilt indices | **ODbL v1.0** | Weekly |
| **6** | **Wikidata** (`query.wikidata.org/sparql`) | **Awards, Craft & Locations** — Oscars, Cannes, Venice, Berlin, BAFTA, Emmy, Golden Globe (`P166`/`P1411`), film movement (`P135`), composer (`P86`), cinematographer (`P344`), source work (`P144`), narrative/filming locations (`P840`/`P915`), color (`P462`) | Polite batched SPARQL (250–500 IDs/req, serial) | **CC0 1.0 Public Domain** | Monthly / Quarterly |
| **7** | **TVmaze API** (`api.tvmaze.com`) | **TV Schedule & Air Status** — broadcast/web network check, next-episode dates, ongoing/ended accuracy | Keyless REST · **20 req / 10 sec** | **CC BY-SA 4.0** (attribution required) | Weekly for ongoing series |
| **8** | **OMDb API** (`omdbapi.com`) | **Rotten Tomatoes % & Metacritic** — critic scores missing from IMDb/TMDB | Free API key · **1,000 req/day** hard cap | Free tier | Trickle queue (`950/day` sorted by votes; Top 10k in ~10 days) |
| **9** | **Kitsu API** (`kitsu.io/api/edge`) | **Optional Anime Fallback** — secondary keyless lookup shown in the Live API Status Strip | Keyless JSON:API | Free · Public tier | On-demand fallback |
| **10** | **Jikan / MAL API** (`api.jikan.moe`) | **Optional Cached MAL Score** — degrades gracefully to cached snapshot on HTTP `429` | Keyless REST · **3 req/s · 60 req/min** | Unofficial wrapper | On-demand / cached fallback |
| **11** | **MovieLens Tag Genome** (`grouplens.org`) | **Mood & Pacing Signal** — 1,100+ abstract tags scored `0.0–1.0` on ~10k–13k films | Static CSV/ZIP | Free · Non-Commercial | Static import once |

### Intentionally Excluded Sources
- **Letterboxd:** No open free API; scraping violates ToS (removed from all Stitch mockups).
- **Direct JustWatch scraping:** Violates ToS — use **TMDB `watch/providers`** (powered by JustWatch, free with credit).
- **Rotten Tomatoes / Metacritic scraping:** Violates ToS — use **OMDb free trickle queue**.
- **Local NAS / Jellyfin:** Out of scope — WatchIndex is purely a cloud discovery & logging index.

---

## 3. Catalog Sizing (Fitted Cleanly Inside Turso's Free 5 GB Limit)

Raw IMDb contains ~10M–12M rows (~75%+ are individual `tvEpisode` rows) and ~59M–90M `title.principals` rows. **DuckDB** filters & rolls everything up *before* writing to Turso:

| Rule | Rows Kept | Notes |
| :--- | :--- | :--- |
| **Drop `tvEpisode` & `videoGame`** | Excluded from main index | Episode/season counts & avg runtime rolled up onto parent series. |
| **Keep Core Catalog (`isAdult = 0`)** | **~450k–520k titles** | Movies, series, miniseries, shorts, TV movies/specials, OVAs/ONAs with `imdb_votes >= 10` **OR** linked in TMDB / `anime-offline-database`. |
| **Keep Adult Titles (`isAdult = 1`)** | **~30k–60k titles** (configurable `ADULT_MIN_VOTES`, default `>= 5`) | Fully indexed and toggleable via Filter panel / `adult:true`; hidden by default. |
| **Cap Principals per Title** | Top-12 cast + core crew (director, writer, creator, composer, cinematographer) | Cuts 60M+ raw rows down to ~3M–4.5M lean credit rows so Turso stays well under **5 GB**! |
| **Estimated Final Turso DB Size** | **~2.2–3.4 GB** | Comfortably inside Turso's **5 GB free limit**, leaving >1.5 GB headroom for growth & household data! |

*(The ETL prints exact byte size before syncing to Turso and supports a safety flag `MAX_DB_MB=4200` + `MIN_VOTES` knob so it never overflows the free 5 GB ceiling.)*

---

## 4. Two-Axis Classification Model

Every title carries **one primary format (`kind`)** plus **multi-value `category_tags[]`**:
- **Primary `kind`:** `movie` · `series` · `miniseries` · `short` · `tv_movie` · `tv_special` · `ova` · `ona` · `music_video`
- **Multi-value `category_tags[]`:** `live_action`, `anime`, `donghua`, `aeni`, `western_animation`, `stop_motion`, `cgi_3d`, `documentary`, `docuseries`, `standup_comedy`, `concert_film`, `reality_tv`, `talk_show`, `variety_show`, `sports_doc`, `true_crime`, `kdrama`, `cdrama`, `jdrama`, `telenovela`, `bollywood_indian`, `tokusatsu`, `anthology`, `arthouse`, `silent_film`, `black_and_white`

*Result:* *Spirited Away* is both `movie` and `anime`; *Arcane* is `series` + `western_animation` (never confused with Japanese anime); *In the Mood for Love* is `movie` + `arthouse`.

---

## 5. Field-to-Source Survivorship & Derived Metrics

| Field / Attribute | Primary Source | Fallback | Hygiene / Rule |
| :--- | :--- | :--- | :--- |
| Display / Original / Native Titles | IMDb `primaryTitle` / `originalTitle` | TMDB / AniList `romaji` + `native` | All indexed in SQLite **FTS5** (`titles_fts`) |
| Exact Release Date | TMDB `release_date` / `first_air_date` | AniList `startDate` → IMDb `startYear` | Store precision (`day` / `month` / `year`) |
| IMDb Rating & Votes | IMDb `title.ratings` | — | Never overwritten; refreshed weekly |
| TMDB Score & Votes | TMDB API | — | Stored separately |
| AniList Score, Favourites & Cours | AniList GraphQL | `anime-offline-database` | Canonical series + child `anime_cours` rows |
| MAL Score (Optional) | Jikan API (cached) | — | Null if rate-limited; never blocks sync |
| RT Critic % & Metacritic | OMDb free trickle queue | — | Null until enriched; prioritized by `imdb_votes DESC` |
| **Bayesian Weighted Score** | ETL computed | — | `(v/(v+m))*R + (m/(v+m))*C` (`m=15k` movie / `5k` series, `C=median`) |
| **Hidden Gem Score (`0–100`)** | ETL computed | — | `R - 0.35 * log10(max(v, 100))`, percentile-scaled within format |
| **Pacing (`0–100`) & Tone (`0–100`)** | ETL heuristic | MovieLens Tag Genome | Powers `Slow Burn ↔ Relentless` and `Cozy ↔ Bleak` sliders (`NULL` if `< 2` matching tag signals) |
| Runtime & Total Binge Minutes | IMDb `runtimeMinutes` | TMDB / AniList | Series total = `episode_count × avg_ep_minutes` |
| Genres (~24) & Subgenres | Union(IMDb, TMDB, AniList) + curated YAML map | — | Includes `rom-com` alias (`Comedy` + `Romance` or mapped keyword) |
| AniList Weighted Tags + Spoilers | AniList GraphQL | — | Stores `rank` (0–100) and `is_spoiler` flag |
| Directors, Writers, Cast, Craft Crew | IMDb `crew` + `principals` + TMDB credits | Wikidata `P86` / `P344` | Deduplicated via `nconst` / `tmdb_person_id` bridge; capped top-12 cast |
| Studios & TV Networks | TMDB + AniList studios | — | Flagged `studio` / `anime_studio` / `network` |
| Certifications & Watch Providers | TMDB `release_dates`, `content_ratings`, `watch/providers` | — | **`IN` default**, `US` / `UK` included; JustWatch credit required |
| Budget, Box Office & ROI | TMDB | Wikidata `P2130`/`P2142` | `0` treated as `NULL`; ROI only when both `>= $100k` |
| Awards & Locations | Wikidata `P166`/`P1411`/`P840`/`P915` | OMDb `Awards` text | Canonical award bodies: Oscar, Cannes, Venice, Berlin, BAFTA, Emmy, GG |
| Adult Flag (`is_adult`) | `OR(IMDb.isAdult, TMDB.adult, AniList.isAdult)` | — | **Indexed & kept**, hidden unless toggled ON or `adult:true` |
| Poster & Backdrop Paths | TMDB `poster_path` + `backdrop_path` | AniList `coverImage.large` | Path strings only; lazy direct CDN with **Archival Plate** fallback |

---

## 6. Automated Pipeline (`watchindex-etl` via GitHub Actions — Free)

No home PC required! One Python 3.12 + **DuckDB** workflow runs **every Sunday 03:00 UTC** (plus a manual **Run Workflow** button anytime you want an immediate sync):

```text
GitHub Actions Runner (Free Ubuntu, 7 GB RAM, 14 GB Disk)
  1. Conditional download: IMDb 7× .tsv.gz + TMDB ID exports + Fribb + anime-offline-database
  2. DuckDB transform: drop tvEpisode/videoGame · rollup seasons/eps · keep isAdult=1 · build ID bridge
  3. Incremental delta enrichment (using persisted Turso enrichment timestamps):
       • TMDB /changes + missing Tier-1/2 details (15–20 req/s)
       • AniList airing/missing anime GraphQL pages
       • Wikidata batched SPARQL (new/unfetched titles)
       • TVmaze status refresh for ongoing series
       • OMDb trickle queue (up to 950 highest-voted unenriched titles/run)
  4. Compute derived scores (weighted, hidden_gem, pacing, tone, roi, total_binge_min) + precomputed facet_counts
  5. Rebuild SQLite snapshot + FTS5 index locally → run Quality Gates (row drop < 10%, DB size < 4.2 GB, FK check)
  6. Push idempotent batched upsert to Turso (libSQL) + record row in `sync_runs` & `source_health`
```

> **Note on Cold Bootstrap:** The **very first** TMDB bulk enrichment (`~120k` Tier-1 calls = ~1.5–2 hrs) runs **once from your Mac** (resumable SQLite checkpoint `raw_cache.sqlite`) and seeds Turso via `turso db shell` / Python batch push — after that, weekly GitHub Actions deltas finish in **~3–8 minutes**!

---

## 7. Compliance & Attribution Checklist

- [ ] **IMDb:** Non-commercial personal use; credit *"Data courtesy of IMDb (non-commercial datasets)"*.
- [ ] **TMDB:** Free non-commercial key; show TMDB logo + *"This product uses the TMDB API but is not endorsed or certified by TMDB."*
- [ ] **JustWatch (via TMDB):** Credit *"Streaming availability provided by JustWatch via TMDB"* wherever watch providers appear.
- [ ] **TVmaze:** Credit *"TV schedule data from TVmaze (CC BY-SA 4.0)"*.
- [ ] **AniList / Fribb / anime-offline-database:** Credit in footer / Data Health page (ODbL databases stay private behind Access).
- [ ] **MovieLens (if enabled):** Credit GroupLens Research (non-commercial).
- [ ] **Privacy Gate:** Entire app protected by **Cloudflare Zero Trust Access** (invite-only ≤ 50 emails — never open anonymously to the public internet).
