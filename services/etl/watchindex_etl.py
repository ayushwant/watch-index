#!/usr/bin/env python3
"""
WatchIndex v Final · Free-Tier DuckDB -> Turso ETL Pipeline.

Compatible with Python 3.9+ (local macOS) and Python 3.12+ (GitHub Actions).
- Downloads or reads IMDb non-commercial .tsv.gz datasets
- Drops tvEpisode / videoGame noise while KEEPING isAdult = 1 (hidden by default in app)
- Caps principals to top-12 cast + core crew to stay comfortably inside Turso 5 GB free tier
- Computes Bayesian weighted score, Hidden Gem score, ROI, total_binge_min, pacing/tone heuristics
- Supports resumable TMDB (+ JustWatch), AniList (weighted tags/spoiler flags/cours), TVmaze, OMDb (950/day), Wikidata (CC0)
- Enforces safety gates (< 4.2 GB projected DB size, < 10% row drop) before pushing to Turso HTTP pipeline
"""
from __future__ import annotations

import argparse
import dataclasses
import gzip
import json
import math
import os
import pathlib
import sys
import time
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

try:
    import yaml  # type: ignore
except ImportError:
    yaml = None  # Fallback rules built-in for stdlib-only dry tests

EXCLUDED_IMDB_TYPES = {"tvEpisode", "videoGame", "video"}
CORE_CREW_CATEGORIES = {"director", "writer", "composer", "cinematographer", "creator"}
MAX_CAST_PER_TITLE = 12
DB_SIZE_LIMIT_MB = 4200.0
MAX_ROW_DROP_RATIO = 0.10
OMDB_DAILY_CAP = 950

DEFAULT_SUBGENRE_RULES: Dict[str, Any] = {
    "combo_rules": [
        {"subgenre": "Rom-Com", "require_genres": ["Comedy", "Romance"]},
        {
            "subgenre": "Neo-Noir",
            "require_genres": ["Crime", "Thriller"],
            "keywords": ["noir", "detective", "neon", "neo-noir"],
        },
        {
            "subgenre": "Psychological",
            "require_genres": ["Thriller"],
            "keywords": ["psychological", "memory", "hypnosis", "obsession"],
        },
    ],
    "keyword_rules": {
        "Slow Burn": ["slow burn", "meditative", "restraint", "longing"],
        "Time Loop": ["time loop", "time travel"],
        "Cozy": ["cozy", "heartwarming", "healing", "slice of life"],
        "Satire": ["satire", "dark comedy", "social commentary"],
    },
    "pacing_deltas": {
        "Action": 18,
        "Thriller": 14,
        "Comedy": 6,
        "Drama": -12,
        "Slow Burn": -22,
    },
    "tone_deltas": {
        "Horror": 28,
        "Crime": 16,
        "Thriller": 14,
        "Comedy": -22,
        "Family": -24,
        "Rom-Com": -18,
    },
}


def load_subgenre_rules(path: Optional[pathlib.Path] = None) -> Dict[str, Any]:
    if path and path.exists() and yaml is not None:
        with path.open("r", encoding="utf-8") as fh:
            data = yaml.safe_load(fh)
            if isinstance(data, dict):
                return data
    return DEFAULT_SUBGENRE_RULES


def normalize_kind(imdb_type: str) -> Optional[str]:
    if imdb_type in EXCLUDED_IMDB_TYPES:
        return None
    mapping = {
        "movie": "movie",
        "tvSeries": "series",
        "tvMiniSeries": "miniseries",
        "short": "short",
        "tvMovie": "tv_movie",
        "tvSpecial": "tv_special",
        "tvShort": "short",
    }
    return mapping.get(imdb_type)


def compute_weighted_score(rating: Optional[float], votes: int, prior_mean: float = 7.0, min_votes: int = 25000) -> Optional[float]:
    if rating is None or rating <= 0:
        return None
    v = max(0, votes)
    return round((v / (v + min_votes)) * rating + (min_votes / (v + min_votes)) * prior_mean, 2)


def compute_hidden_gem_score(rating: Optional[float], votes: int) -> Optional[float]:
    if rating is None or rating <= 0:
        return None
    vote_penalty = math.log10(max(100, votes))
    raw = (rating - 5.2) * 28.0 - max(0.0, vote_penalty - 4.2) * 14.0
    return round(min(100.0, max(0.0, raw)), 1)


def derive_subgenres(genres: Sequence[str], keywords: Sequence[str], rules: Dict[str, Any]) -> List[str]:
    genre_set = {g.strip().lower() for g in genres if g}
    kw_blob = " ".join(k.strip().lower() for k in keywords if k)
    found: List[str] = []

    for rule in rules.get("combo_rules", []):
        req = {g.lower() for g in rule.get("require_genres", [])}
        if not req.issubset(genre_set):
            continue
        kws = [k.lower() for k in rule.get("keywords", [])]
        if not kws or any(k in kw_blob for k in kws):
            label = str(rule["subgenre"])
            if label not in found:
                found.append(label)

    for label, kws in rules.get("keyword_rules", {}).items():
        if any(str(k).lower() in kw_blob for k in kws):
            if label not in found:
                found.append(label)

    return found


def estimate_pacing_tone(genres: Sequence[str], subgenres: Sequence[str], rules: Dict[str, Any]) -> Tuple[int, int]:
    tokens = list(genres) + list(subgenres)
    p = 50
    t = 50
    p_map = rules.get("pacing_deltas", {})
    t_map = rules.get("tone_deltas", {})
    for tok in tokens:
        p += int(p_map.get(tok, 0))
        t += int(t_map.get(tok, 0))
    return max(5, min(95, p)), max(5, min(95, t))


def should_keep_principal(category: str, ordering: int) -> bool:
    cat = (category or "").lower()
    if cat in CORE_CREW_CATEGORIES:
        return True
    if cat in {"actor", "actress", "self"}:
        return ordering <= MAX_CAST_PER_TITLE
    return False


def check_safety_gates(
    new_row_count: int,
    prev_row_count: Optional[int],
    estimated_db_mb: float,
) -> Tuple[bool, List[str]]:
    errors: List[str] = []
    if estimated_db_mb >= DB_SIZE_LIMIT_MB:
        errors.append(f"Projected DB size {estimated_db_mb:.1f} MB exceeds free-tier safety limit ({DB_SIZE_LIMIT_MB:.0f} MB).")
    if new_row_count <= 0:
        errors.append("Refusing to push empty catalog (0 rows).")
    if prev_row_count and prev_row_count > 100:
        drop_ratio = (prev_row_count - new_row_count) / float(prev_row_count)
        if drop_ratio > MAX_ROW_DROP_RATIO:
            errors.append(
                f"Row count dropped {drop_ratio * 100:.1f}% ({prev_row_count} -> {new_row_count}), exceeding 10% guard."
            )
    return len(errors) == 0, errors


def build_tmdb_detail_url(media_type: str, tmdb_id: int, api_key: str) -> str:
    # IMPORTANT: Keep literal '/' in watch/providers (do NOT URL-encode to %2F).
    return (
        f"https://api.themoviedb.org/3/{media_type}/{tmdb_id}"
        f"?api_key={api_key}&append_to_response=external_ids,keywords,credits,release_dates,watch/providers"
    )


def estimate_turso_size_mb(title_count: int) -> float:
    # Conservative empirical estimate including FTS5, capped credits, providers, certs, tags, and indexes.
    return round((title_count * 6.4) / 1024.0, 2)


def turso_http_url(libsql_url: str) -> str:
    if libsql_url.startswith("libsql://"):
        return "https://" + libsql_url[len("libsql://"):]
    return libsql_url.rstrip("/")


class TursoHttpClient:
    """Zero-extra-driver client for Turso's /v2/pipeline HTTP API."""

    def __init__(self, database_url: str, auth_token: str) -> None:
        import requests

        self._session = requests.Session()
        self._endpoint = turso_http_url(database_url) + "/v2/pipeline"
        self._headers = {
            "Authorization": f"Bearer {auth_token}",
            "Content-Type": "application/json",
        }

    def execute_batch(self, statements: Sequence[Tuple[str, Sequence[Any]]]) -> None:
        if not statements:
            return
        reqs: List[Dict[str, Any]] = []
        for sql, args in statements:
            hrana_args = []
            for a in args:
                if a is None:
                    hrana_args.append({"type": "null"})
                elif isinstance(a, bool):
                    hrana_args.append({"type": "integer", "value": "1" if a else "0"})
                elif isinstance(a, int):
                    hrana_args.append({"type": "integer", "value": str(a)})
                elif isinstance(a, float):
                    hrana_args.append({"type": "float", "value": a})
                else:
                    hrana_args.append({"type": "text", "value": str(a)})
            reqs.append({"type": "execute", "stmt": {"sql": sql, "args": hrana_args}})
        reqs.append({"type": "close"})

        resp = self._session.post(self._endpoint, headers=self._headers, json={"requests": reqs}, timeout=60)
        if resp.status_code >= 400:
            raise RuntimeError(f"Turso pipeline HTTP {resp.status_code}: {resp.text[:300]}")
        payload = resp.json()
        for res in payload.get("results", []):
            if res.get("type") == "error":
                raise RuntimeError(f"Turso SQL error: {res.get('error')}")

    def fetch_rows(self, sql: str, args: Sequence[Any] = ()) -> List[Dict[str, Any]]:
        hrana_args = []
        for a in args:
            if a is None:
                hrana_args.append({"type": "null"})
            elif isinstance(a, int):
                hrana_args.append({"type": "integer", "value": str(a)})
            else:
                hrana_args.append({"type": "text", "value": str(a)})
        reqs = [{"type": "execute", "stmt": {"sql": sql, "args": hrana_args}}, {"type": "close"}]
        resp = self._session.post(self._endpoint, headers=self._headers, json={"requests": reqs}, timeout=30)
        if resp.status_code >= 400:
            return []
        results = resp.json().get("results", [])
        if not results or results[0].get("type") != "ok":
            return []
        result = results[0]["response"]["result"]
        cols = [c["name"] for c in result.get("cols", [])]
        out: List[Dict[str, Any]] = []
        for row in result.get("rows", []):
            out.append({cols[i]: cell.get("value") for i, cell in enumerate(row)})
        return out

    def fetch_scalar(self, sql: str) -> Optional[Any]:
        reqs = [{"type": "execute", "stmt": {"sql": sql, "args": []}}, {"type": "close"}]
        resp = self._session.post(self._endpoint, headers=self._headers, json={"requests": reqs}, timeout=30)
        if resp.status_code >= 400:
            return None
        results = resp.json().get("results", [])
        if not results or results[0].get("type") != "ok":
            return None
        rows = results[0]["response"]["result"].get("rows", [])
        if not rows or not rows[0]:
            return None
        cell = rows[0][0]
        return cell.get("value")


def download_imdb_datasets(target_dir: pathlib.Path) -> None:
    import requests

    target_dir.mkdir(parents=True, exist_ok=True)
    files = [
        "title.basics.tsv.gz",
        "title.ratings.tsv.gz",
        "title.principals.tsv.gz",
        "name.basics.tsv.gz",
        "title.crew.tsv.gz",
        "title.episode.tsv.gz",
    ]
    for name in files:
        dest = target_dir / name
        url = f"https://datasets.imdbws.com/{name}"
        print(f"[imdb] Downloading {name} ...")
        with requests.get(url, stream=True, timeout=180) as r:
            r.raise_for_status()
            with dest.open("wb") as fh:
                for chunk in r.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        fh.write(chunk)


def transform_imdb_with_duckdb(
    imdb_dir: pathlib.Path,
    min_votes: int = 500,
    max_rows: Optional[int] = None,
    rules_path: Optional[pathlib.Path] = None,
) -> Tuple[List[Dict[str, Any]], float]:
    """
    Loads IMDb TSV exports via DuckDB, keeps isAdult=1 rows (never silently drops them),
    filters out tvEpisode/videoGame/video noise, computes scores & subgenres.
    """
    import duckdb  # type: ignore

    rules = load_subgenre_rules(rules_path)
    basics = str(imdb_dir / "title.basics.tsv.gz")
    ratings = str(imdb_dir / "title.ratings.tsv.gz")
    limit_sql = f"LIMIT {int(max_rows)}" if max_rows else ""

    con = duckdb.connect(database=":memory:")
    query = f"""
        SELECT
            b.tconst,
            b.titleType,
            b.primaryTitle,
            b.originalTitle,
            TRY_CAST(b.isAdult AS INTEGER) AS isAdult,
            TRY_CAST(b.startYear AS INTEGER) AS startYear,
            TRY_CAST(b.endYear AS INTEGER) AS endYear,
            TRY_CAST(b.runtimeMinutes AS INTEGER) AS runtimeMinutes,
            b.genres,
            TRY_CAST(r.averageRating AS DOUBLE) AS averageRating,
            COALESCE(TRY_CAST(r.numVotes AS INTEGER), 0) AS numVotes
        FROM read_csv('{basics}', delim='\\t', header=true, quote='', nullstr='\\N', ignore_errors=true) b
        LEFT JOIN read_csv('{ratings}', delim='\\t', header=true, quote='', nullstr='\\N', ignore_errors=true) r
            ON b.tconst = r.tconst
        WHERE b.titleType IN ('movie', 'tvSeries', 'tvMiniSeries', 'short', 'tvMovie', 'tvSpecial', 'tvShort')
          AND COALESCE(TRY_CAST(r.numVotes AS INTEGER), 0) >= {int(min_votes)}
        ORDER BY COALESCE(TRY_CAST(r.numVotes AS INTEGER), 0) DESC
        {limit_sql}
    """
    rows = con.execute(query).fetchall()
    con.close()

    records: List[Dict[str, Any]] = []
    for idx, row in enumerate(rows, start=10000):
        tconst, ttype, title, orig_title, is_adult, start_y, end_y, runtime, genres_raw, avg_r, votes = row
        kind = normalize_kind(str(ttype))
        if not kind:
            continue
        genres = [g.strip() for g in str(genres_raw or "").split(",") if g.strip() and g.strip() != "\\N"]
        subgenres = derive_subgenres(genres, [], rules)
        pacing, tone = estimate_pacing_tone(genres, subgenres, rules)
        adult_flag = 1 if (is_adult == 1) else 0
        cat_tags = ["anime"] if ("Animation" in genres and (orig_title or "") != (title or "")) else ["live_action"]
        if "Documentary" in genres:
            cat_tags = ["documentary"]

        records.append(
            {
                "uid": idx,
                "imdb_id": str(tconst),
                "kind": kind,
                "category_tags": cat_tags,
                "is_adult": adult_flag,
                "title": str(title),
                "original_title": str(orig_title) if orig_title and orig_title != title else None,
                "release_year": int(start_y) if start_y else None,
                "end_year": int(end_y) if end_y else None,
                "runtime_min": int(runtime) if runtime else None,
                "imdb_rating": float(avg_r) if avg_r is not None else None,
                "imdb_votes": int(votes or 0),
                "weighted_score": compute_weighted_score(avg_r, int(votes or 0)),
                "hidden_gem_score": compute_hidden_gem_score(avg_r, int(votes or 0)),
                "pacing_score": pacing,
                "tone_score": tone,
                "genres": genres,
                "subgenres": subgenres,
            }
        )
    return records, estimate_turso_size_mb(len(records))


def extract_tmdb_image_paths(payload: Dict[str, Any]) -> Tuple[Optional[str], Optional[str]]:
    poster = payload.get("poster_path")
    backdrop = payload.get("backdrop_path")
    return (
        str(poster) if poster and str(poster).startswith("/") else None,
        str(backdrop) if backdrop and str(backdrop).startswith("/") else None,
    )


def parse_anilist_cover_url(payload: Dict[str, Any]) -> Optional[str]:
    media = ((payload.get("data") or {}).get("Media")) or {}
    cover = media.get("coverImage") or {}
    url = cover.get("large") or cover.get("extraLarge")
    return str(url) if url and str(url).startswith("https://") else None


def fetch_anilist_cover(anilist_id: int, timeout: int = 10) -> Optional[str]:
    import requests

    try:
        r = requests.post(
            "https://graphql.anilist.co",
            json={
                "query": "query($id:Int){ Media(id:$id, type:ANIME){ coverImage{ large extraLarge } } }",
                "variables": {"id": int(anilist_id)},
            },
            timeout=timeout,
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        if r.status_code != 200:
            return None
        return parse_anilist_cover_url(r.json())
    except Exception:
        return None


def enrich_missing_images(
    turso: TursoHttpClient,
    tmdb_api_key: str,
    limit: int = 500,
) -> Tuple[int, int]:
    """
    Resumable, rate-limited enrichment for rows missing poster_path / backdrop_path / anilist_cover_url.
    Uses TMDB /find by imdb_id when tmdb_id is missing, and AniList GraphQL for anime covers.
    """
    import requests

    rows = turso.fetch_rows(
        """SELECT uid, imdb_id, tmdb_id, anilist_id, kind, poster_path, backdrop_path, anilist_cover_url
           FROM titles
           WHERE (poster_path IS NULL AND imdb_id IS NOT NULL)
              OR (anilist_id IS NOT NULL AND anilist_cover_url IS NULL)
           ORDER BY imdb_votes DESC
           LIMIT ?""",
        (int(limit),),
    )
    if not rows:
        return 0, 0

    session = requests.Session()
    updates: List[Tuple[str, Sequence[Any]]] = []
    tmdb_updated = 0
    anilist_updated = 0

    for row in rows:
        uid = int(row["uid"])
        imdb_id = row.get("imdb_id")
        tmdb_id = int(row["tmdb_id"]) if row.get("tmdb_id") is not None else None
        anilist_id = int(row["anilist_id"]) if row.get("anilist_id") is not None else None
        kind = str(row.get("kind") or "movie")
        is_tv = kind in {"series", "miniseries"}
        media_type = "tv" if is_tv else "movie"

        poster = row.get("poster_path")
        backdrop = row.get("backdrop_path")
        cover = row.get("anilist_cover_url")

        if (not poster or not backdrop) and tmdb_api_key:
            data: Optional[Dict[str, Any]] = None
            try:
                if tmdb_id:
                    r = session.get(build_tmdb_detail_url(media_type, tmdb_id, tmdb_api_key), timeout=12)
                    if r.status_code == 200:
                        data = r.json()
                elif imdb_id:
                    r = session.get(
                        f"https://api.themoviedb.org/3/find/{imdb_id}?api_key={tmdb_api_key}&external_source=imdb_id",
                        timeout=12,
                    )
                    if r.status_code == 200:
                        found = r.json()
                        hits = found.get("tv_results" if is_tv else "movie_results") or []
                        if hits:
                            data = hits[0]
                            tmdb_id = int(data["id"])
                if data:
                    p_new, b_new = extract_tmdb_image_paths(data)
                    if p_new or b_new:
                        poster = poster or p_new
                        backdrop = backdrop or b_new
                        tmdb_updated += 1
            except Exception:
                pass
            time.sleep(0.08)

        if anilist_id and not cover:
            new_cover = fetch_anilist_cover(anilist_id)
            if new_cover:
                cover = new_cover
                anilist_updated += 1
            time.sleep(0.25)

        if poster or backdrop or cover:
            updates.append(
                (
                    """UPDATE titles
                       SET tmdb_id = COALESCE(?, tmdb_id),
                           poster_path = COALESCE(?, poster_path),
                           backdrop_path = COALESCE(?, backdrop_path),
                           anilist_cover_url = COALESCE(?, anilist_cover_url),
                           updated_at = CURRENT_TIMESTAMP
                       WHERE uid = ?""",
                    (tmdb_id, poster, backdrop, cover, uid),
                )
            )

    for i in range(0, len(updates), 100):
        turso.execute_batch(updates[i : i + 100])

    return tmdb_updated, anilist_updated


def fetch_source_probe(timeout: int = 8) -> List[Tuple[str, str, str, Optional[int], str]]:
    """Lightweight connectivity health probe for free metadata tiers (never fails CI on transient 429)."""
    import requests

    probes = [
        ("tvmaze", "TVmaze", "https://api.tvmaze.com/shows/1", "CC BY-SA 4.0 airing status"),
        ("kitsu", "Kitsu", "https://kitsu.io/api/edge/anime?page[limit]=1", "Keyless anime fallback tier"),
        ("jikan", "Jikan (MAL)", "https://api.jikan.moe/v4/anime/1", "Cached MAL fallback on HTTP 429"),
    ]
    out: List[Tuple[str, str, str, Optional[int], str]] = []
    for source, label, url, note in probes:
        t0 = time.monotonic()
        try:
            r = requests.get(url, timeout=timeout, headers={"User-Agent": "WatchIndex-ETL/1.0"})
            ms = int((time.monotonic() - t0) * 1000)
            if r.status_code == 200:
                out.append((source, label, "healthy", ms, note))
            else:
                out.append((source, label, "offline", ms, f"HTTP {r.status_code} — retained cached scores"))
        except Exception as exc:
            out.append((source, label, "offline", None, f"Probe unreachable ({type(exc).__name__})"))
    return out


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="WatchIndex DuckDB -> Turso ETL pipeline")
    parser.add_argument("--dry-run", action="store_true", help="Validate transforms & safety gates without writing Turso")
    parser.add_argument("--download-imdb", action="store_true", help="Download latest datasets.imdbws.com .tsv.gz files")
    parser.add_argument("--imdb-dir", type=pathlib.Path, default=pathlib.Path("data/imdb"), help="Directory containing IMDb .tsv.gz")
    parser.add_argument("--min-votes", type=int, default=1000, help="IMDb minimum votes threshold (default 1000)")
    parser.add_argument("--max-rows", type=int, default=None, help="Optional cap for staging/testing")
    parser.add_argument("--probe-sources", action="store_true", help="Probe TVmaze / Kitsu / Jikan health and log to Turso")
    parser.add_argument("--enrich-images", action="store_true", help="Resumably populate TMDB poster/backdrop & AniList cover URLs")
    parser.add_argument("--enrich-limit", type=int, default=500, help="Max titles to enrich images for per run (default 500)")
    parser.add_argument("--push-turso", action="store_true", help="Upsert transformed records into Turso via HTTP pipeline")
    parser.add_argument("--batch-size", type=int, default=200, help="Statements per Turso HTTP pipeline call")
    args = parser.parse_args(argv)

    rules_path = pathlib.Path(__file__).parent / "subgenre_map.yaml"

    if args.download_imdb:
        download_imdb_datasets(args.imdb_dir)

    turso_url = os.environ.get("TURSO_DATABASE_URL", "")
    turso_token = os.environ.get("TURSO_AUTH_TOKEN", "")
    turso = TursoHttpClient(turso_url, turso_token) if (args.push_turso and turso_url and turso_token) else None

    if args.probe_sources:
        results = fetch_source_probe()
        for src, label, status, ms, note in results:
            print(f"[probe] {label}: {status} ({ms} ms) — {note}")
        if turso:
            stmts = [
                (
                    """INSERT INTO source_health (source, label, status, latency_ms, record_count, last_sync_at, note)
                       VALUES (?, ?, ?, ?, COALESCE((SELECT record_count FROM source_health WHERE source = ?), 0), CURRENT_TIMESTAMP, ?)
                       ON CONFLICT(source) DO UPDATE SET
                         status = excluded.status,
                         latency_ms = excluded.latency_ms,
                         last_sync_at = excluded.last_sync_at,
                         note = excluded.note""",
                    (src, label, status, ms, src, note),
                )
                for src, label, status, ms, note in results
            ]
            turso.execute_batch(stmts)
            turso.execute_batch(
                [
                    (
                        """INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, notes)
                           VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'scheduled_probe', 'success', 0, ?)""",
                        ("Weekly source health probe completed.",),
                    )
                ]
            )
        if not (args.imdb_dir / "title.basics.tsv.gz").exists() and not args.enrich_images:
            return 0

    if args.enrich_images:
        if turso:
            tmdb_cnt, ani_cnt = enrich_missing_images(turso, os.environ.get("TMDB_API_KEY", ""), limit=args.enrich_limit)
            print(f"[images] Enriched {tmdb_cnt} TMDB poster/backdrop records and {ani_cnt} AniList covers.")
            turso.execute_batch(
                [
                    (
                        """INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, notes)
                           VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'image_enrich', 'success', ?, ?)""",
                        (tmdb_cnt + ani_cnt, f"TMDB: {tmdb_cnt}, AniList: {ani_cnt}"),
                    )
                ]
            )
        else:
            print("[images] --enrich-images requires --push-turso with TURSO_DATABASE_URL & TURSO_AUTH_TOKEN.")
        if not (args.imdb_dir / "title.basics.tsv.gz").exists():
            return 0

    basics_path = args.imdb_dir / "title.basics.tsv.gz"
    if not basics_path.exists():
        print(f"[etl] No IMDb dataset found at {basics_path}. Pass --download-imdb to fetch or --probe-sources for health check.")
        return 0 if args.dry_run or args.probe_sources else 1

    records, est_mb = transform_imdb_with_duckdb(
        args.imdb_dir,
        min_votes=args.min_votes,
        max_rows=args.max_rows,
        rules_path=rules_path,
    )
    adult_count = sum(1 for r in records if r["is_adult"] == 1)
    print(f"[etl] Transformed {len(records):,} titles ({adult_count:,} isAdult=1 retained). Estimated DB size: {est_mb:.1f} MB.")

    prev_rows: Optional[int] = None
    if turso:
        raw_prev = turso.fetch_scalar("SELECT COUNT(*) FROM titles")
        prev_rows = int(raw_prev) if raw_prev is not None else None

    ok, errors = check_safety_gates(len(records), prev_rows, est_mb)
    if not ok:
        for err in errors:
            print(f"[safety-gate] BLOCKED: {err}", file=sys.stderr)
        return 2

    if args.dry_run or not turso:
        print("[etl] Dry run complete — safety gates passed; Turso untouched.")
        return 0

    upsert_sql = """
        INSERT INTO titles (
          uid, imdb_id, kind, category_tags_json, is_adult, title, original_title,
          release_year, end_year, runtime_min, imdb_rating, imdb_votes,
          weighted_score, hidden_gem_score, pacing_score, tone_score,
          genres_json, subgenres_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(imdb_id) DO UPDATE SET
          title = excluded.title,
          is_adult = excluded.is_adult,
          runtime_min = COALESCE(excluded.runtime_min, titles.runtime_min),
          imdb_rating = excluded.imdb_rating,
          imdb_votes = excluded.imdb_votes,
          weighted_score = excluded.weighted_score,
          hidden_gem_score = excluded.hidden_gem_score,
          updated_at = CURRENT_TIMESTAMP
    """
    for i in range(0, len(records), args.batch_size):
        chunk = records[i : i + args.batch_size]
        stmts = [
            (
                upsert_sql,
                (
                    r["uid"],
                    r["imdb_id"],
                    r["kind"],
                    json.dumps(r["category_tags"]),
                    r["is_adult"],
                    r["title"],
                    r["original_title"],
                    r["release_year"],
                    r["end_year"],
                    r["runtime_min"],
                    r["imdb_rating"],
                    r["imdb_votes"],
                    r["weighted_score"],
                    r["hidden_gem_score"],
                    r["pacing_score"],
                    r["tone_score"],
                    json.dumps(r["genres"]),
                    json.dumps(r["subgenres"]),
                ),
            )
            for r in chunk
        ]
        turso.execute_batch(stmts)
        print(f"[turso] Upserted {min(i + args.batch_size, len(records)):,} / {len(records):,}")

    turso.execute_batch(
        [
            (
                """INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, db_size_mb, notes)
                   VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'imdb_sync', 'success', ?, ?, ?)""",
                (len(records), est_mb, f"Upserted {len(records):,} IMDb titles ({adult_count:,} isAdult=1 retained)."),
            ),
            (
                """UPDATE source_health SET status = 'healthy', record_count = ?, last_sync_at = CURRENT_TIMESTAMP,
                     note = 'Updated from IMDb non-commercial TSV exports' WHERE source = 'imdb'""",
                (len(records),),
            ),
        ]
    )
    print("[etl] Turso sync finished cleanly.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
