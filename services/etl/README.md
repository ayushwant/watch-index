# WatchIndex ETL (`services/etl`)

Free-tier weekly metadata pipeline built with **Python 3.9+ / 3.12 + DuckDB → Turso HTTP pipeline (`/v2/pipeline`)**.

## Design Guarantees
- **Keeps `isAdult = 1` records** in the catalog (hidden by default in the API & UI; toggled explicitly or via `adult:true`).
- **Drops `tvEpisode` / `videoGame` / `video`** noise from IMDb exports to stay comfortably inside Turso's **5 GB free tier** (~2.2–3.4 GB estimated at full ~500k titles with capped top-12 cast + core crew).
- **Safety gates:** refuses to push if projected DB size ≥ 4.2 GB or if total row count drops > 10% compared to the previous snapshot.
- **Literal `watch/providers`:** never URL-encodes the slash in TMDB `append_to_response`.

## Run Locally on macOS
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r services/etl/requirements.txt

# 1. Dry-run download & transform check (never writes to Turso)
python3 services/etl/watchindex_etl.py --download-imdb --dry-run --min-votes 1000

# 2. Push to Turso (reads TURSO_DATABASE_URL & TURSO_AUTH_TOKEN from shell env)
set -a && source .env && set +a
python3 services/etl/watchindex_etl.py --push-turso --min-votes 1000
```

## Unit Tests (Zero Network)
```bash
python3 -m unittest services/etl/test_etl.py
```
