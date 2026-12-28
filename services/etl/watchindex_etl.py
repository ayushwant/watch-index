#!/usr/bin/env python3
"""
WatchIndex v Final · Free-Tier DuckDB -> Turso ETL Pipeline.

Compatible with Python 3.9+ (local macOS) and Python 3.12+ (GitHub Actions).
- Downloads or reads IMDb non-commercial .tsv.gz datasets
- Drops tvEpisode / videoGame / video noise while KEEPING isAdult = 1 (hidden by default in app)
- Extracts core crew + top-12 cast from title.principals + name.basics in DuckDB
- Upserts titles cleanly by imdb_id (never collides with seeded uids 1001..1099)
- Enriches highest-voted titles from TMDB (+ literal watch/providers for IN/US/UK,
  certs, original_language, origin_countries, synopsis, keywords, studios/networks,
  budget/revenue/ROI, collections, posters/backdrops) + AniList anime cover URLs
- Rebuilds facet_counts atomically inside Turso SQL for both include_adult = 0 and 1
- Enforces safety gates (< 4.2 GB projected DB size, < 10% row drop)
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import math
import os
import pathlib
import sys
import threading
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

try:
    import yaml  # type: ignore
except ImportError:
    yaml = None

EXCLUDED_IMDB_TYPES = {"tvEpisode", "videoGame", "video"}
CORE_CREW_CATEGORIES = {"director", "writer", "composer", "cinematographer", "creator"}
MAX_CAST_PER_TITLE = 12
DB_SIZE_LIMIT_MB = 4200.0
MAX_ROW_DROP_RATIO = 0.10
TARGET_COUNTRIES = ("IN", "US", "UK")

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
        {
            "subgenre": "Whodunit",
            "require_genres": ["Mystery"],
            "keywords": ["murder mystery", "whodunit", "investigation", "locked room"],
        },
    ],
    "keyword_rules": {
        "Slow Burn": ["slow burn", "meditative", "restraint", "longing"],
        "Time Loop": ["time loop", "time travel", "temporal"],
        "Dystopian": ["dystopia", "dystopian", "totalitarian", "post-apocalyptic"],
        "Cozy": ["cozy", "heartwarming", "healing", "slice of life"],
        "Satire": ["satire", "dark comedy", "social commentary", "absurd"],
        "Surreal": ["surreal", "dream", "psychedelic", "hallucination"],
        "Period Piece": ["period drama", "historical", "1960s", "1950s", "victorian", "samurai"],
    },
    "pacing_deltas": {
        "Action": 18,
        "Thriller": 14,
        "Adventure": 10,
        "Comedy": 6,
        "Drama": -12,
        "Slow Burn": -22,
    },
    "tone_deltas": {
        "Horror": 28,
        "Crime": 16,
        "Thriller": 14,
        "War": 22,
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


def normalize_credit_role(category: str) -> Optional[str]:
    cat = (category or "").strip().lower()
    if cat in {"actor", "actress"}:
        return "actor"
    if cat in CORE_CREW_CATEGORIES:
        return cat
    return None


def parse_character_name(raw: Optional[str]) -> Optional[str]:
    if not raw or raw == "\\N":
        return None
    text = str(raw).strip()
    if text.startswith("["):
        try:
            arr = json.loads(text)
            if isinstance(arr, list) and arr:
                first = str(arr[0]).strip()
                return first[:80] if first else None
        except Exception:
            return None
    return text[:80] if text else None


def compute_weighted_score(
    rating: Optional[float], votes: int, prior_mean: float = 7.0, min_votes: int = 25000
) -> Optional[float]:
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
    if cat in {"actor", "actress"}:
        return ordering <= MAX_CAST_PER_TITLE
    return False


def derive_category_tags(
    genres: Sequence[str],
    origin_countries: Sequence[str],
    is_tv: bool,
    original_title: Optional[str] = None,
    title: Optional[str] = None,
) -> List[str]:
    gset = {g.lower() for g in genres}
    cset = {c.upper() for c in origin_countries}
    if "animation" in gset:
        if "JP" in cset or (not cset and (original_title or "") != (title or "")):
            return ["anime"]
        return ["western_animation"]
    if "documentary" in gset:
        return ["docuseries" if is_tv else "documentary"]
    if "KR" in cset and is_tv:
        return ["kdrama", "live_action"]
    if "IN" in cset:
        return ["live_action", "bollywood_indian"]
    return ["live_action"]


def check_safety_gates(
    new_row_count: int,
    prev_row_count: Optional[int],
    estimated_db_mb: float,
) -> Tuple[bool, List[str]]:
    errors: List[str] = []
    if estimated_db_mb >= DB_SIZE_LIMIT_MB:
        errors.append(
            f"Projected DB size {estimated_db_mb:.1f} MB exceeds free-tier safety limit ({DB_SIZE_LIMIT_MB:.0f} MB)."
        )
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
    cert_field = "content_ratings" if media_type == "tv" else "release_dates"
    return (
        f"https://api.themoviedb.org/3/{media_type}/{tmdb_id}"
        f"?api_key={api_key}&append_to_response=external_ids,keywords,credits,{cert_field},watch/providers"
    )


def estimate_turso_size_mb(title_count: int, credit_count: int = 0) -> float:
    # Conservative empirical estimate including FTS5, capped credits, providers, certs, tags, and indexes.
    base_mb = (title_count * 2.4) / 1024.0
    credits_mb = (credit_count * 0.14) / 1024.0 if credit_count else (title_count * 1.8) / 1024.0
    return round(base_mb + credits_mb, 2)


def turso_http_url(libsql_url: str) -> str:
    if libsql_url.startswith("libsql://"):
        return "https://" + libsql_url[len("libsql://") :]
    return libsql_url.rstrip("/")


def extract_tmdb_image_paths(payload: Dict[str, Any]) -> Tuple[Optional[str], Optional[str]]:
    poster = payload.get("poster_path")
    backdrop = payload.get("backdrop_path")
    return (
        str(poster) if poster and str(poster).startswith("/") else None,
        str(backdrop) if backdrop and str(backdrop).startswith("/") else None,
    )


def extract_tmdb_enrichment(
    payload: Dict[str, Any],
    is_tv: bool,
    existing_genres: Sequence[str],
    rules: Dict[str, Any],
) -> Dict[str, Any]:
    poster_path, backdrop_path = extract_tmdb_image_paths(payload)
    orig_lang = str(payload.get("original_language") or "").strip().lower() or None

    raw_countries = payload.get("origin_country") or []
    if not raw_countries and isinstance(payload.get("production_countries"), list):
        raw_countries = [c.get("iso_3166_1") for c in payload["production_countries"] if isinstance(c, dict)]
    origin_countries = [str(c).upper() for c in raw_countries if c][:5]

    overview = str(payload.get("overview") or "").strip()
    synopsis = overview[:1200] if overview else None
    release_date = str(payload.get("first_air_date" if is_tv else "release_date") or "").strip() or None
    status = str(payload.get("status") or "").strip() or None

    vote_avg = payload.get("vote_average")
    tmdb_score = round(float(vote_avg), 2) if isinstance(vote_avg, (int, float)) and vote_avg > 0 else None

    budget = int(payload["budget"]) if not is_tv and (payload.get("budget") or 0) > 0 else None
    revenue = int(payload["revenue"]) if not is_tv and (payload.get("revenue") or 0) > 0 else None
    roi_ratio = round(revenue / float(budget), 2) if budget and revenue else None

    col = payload.get("belongs_to_collection") if isinstance(payload.get("belongs_to_collection"), dict) else None
    collection_id = int(col["id"]) if col and col.get("id") else None
    collection_name = str(col["name"])[:120] if col and col.get("name") else None

    season_count = int(payload["number_of_seasons"]) if is_tv and payload.get("number_of_seasons") else None
    episode_count = int(payload["number_of_episodes"]) if is_tv and payload.get("number_of_episodes") else None

    kw_obj = payload.get("keywords") or {}
    kw_list = kw_obj.get("results" if is_tv else "keywords") if isinstance(kw_obj, dict) else []
    keywords = [str(k["name"]).strip() for k in (kw_list or []) if isinstance(k, dict) and k.get("name")][:12]

    subgenres = derive_subgenres(existing_genres, keywords, rules)
    pacing_score, tone_score = estimate_pacing_tone(existing_genres, subgenres, rules)
    category_tags = derive_category_tags(
        existing_genres,
        origin_countries,
        is_tv,
        original_title=payload.get("original_name" if is_tv else "original_title"),
        title=payload.get("name" if is_tv else "title"),
    )

    studios = [
        str(c["name"]).strip()
        for c in (payload.get("production_companies") or [])
        if isinstance(c, dict) and c.get("name")
    ][:4]
    networks = (
        [
            str(n["name"]).strip()
            for n in (payload.get("networks") or [])
            if isinstance(n, dict) and n.get("name")
        ][:3]
        if is_tv
        else []
    )

    # Regional watch providers (IN / US / UK)
    providers: List[Tuple[str, str, str]] = []
    wp_results = ((payload.get("watch/providers") or {}).get("results")) or {}
    for cc in TARGET_COUNTRIES:
        bucket = wp_results.get(cc) if isinstance(wp_results, dict) else None
        if not isinstance(bucket, dict):
            continue
        seen_pairs = set()
        for mode_key, norm_mode in (("flatrate", "flatrate"), ("free", "free"), ("ads", "free"), ("rent", "rent"), ("buy", "buy")):
            for p in bucket.get(mode_key) or []:
                pname = str(p.get("provider_name") or "").strip() if isinstance(p, dict) else ""
                if pname and (pname, norm_mode) not in seen_pairs:
                    seen_pairs.add((pname, norm_mode))
                    providers.append((cc, pname, norm_mode))

    # Regional certifications (IN / US / UK)
    certs: List[Tuple[str, str]] = []
    if is_tv:
        cr_results = ((payload.get("content_ratings") or {}).get("results")) or []
        for entry in cr_results:
            if not isinstance(entry, dict):
                continue
            cc = str(entry.get("iso_3166_1") or "").upper()
            rating = str(entry.get("rating") or "").strip()
            if cc in TARGET_COUNTRIES and rating:
                certs.append((cc, rating))
    else:
        rd_results = ((payload.get("release_dates") or {}).get("results")) or []
        for entry in rd_results:
            if not isinstance(entry, dict):
                continue
            cc = str(entry.get("iso_3166_1") or "").upper()
            if cc not in TARGET_COUNTRIES:
                continue
            for rel in entry.get("release_dates") or []:
                cert_val = str((rel or {}).get("certification") or "").strip()
                if cert_val:
                    certs.append((cc, cert_val))
                    break

    return {
        "tmdb_id": int(payload["id"]) if payload.get("id") else None,
        "poster_path": poster_path,
        "backdrop_path": backdrop_path,
        "original_language": orig_lang,
        "origin_countries": origin_countries,
        "synopsis": synopsis,
        "release_date": release_date,
        "status": status,
        "tmdb_score": tmdb_score,
        "budget_usd": budget,
        "revenue_usd": revenue,
        "roi_ratio": roi_ratio,
        "collection_id": collection_id,
        "collection_name": collection_name,
        "season_count": season_count,
        "episode_count": episode_count,
        "keywords": keywords,
        "subgenres": subgenres,
        "pacing_score": pacing_score,
        "tone_score": tone_score,
        "category_tags": category_tags,
        "studios": studios,
        "networks": networks,
        "providers": providers,
        "certs": certs,
    }


def parse_anilist_cover_url(payload: Dict[str, Any]) -> Optional[str]:
    media = ((payload.get("data") or {}).get("Media")) or {}
    cover = media.get("coverImage") or {}
    url = cover.get("large") or cover.get("extraLarge")
    return str(url) if url and str(url).startswith("https://") else None


def build_facet_count_statements() -> List[Tuple[str, Sequence[Any]]]:
    """
    Atomic SQL statements rebuilding facet_counts inside Turso for both
    include_adult = 0 and include_adult = 1 with zero client-side data downloads.
    """
    stmts: List[Tuple[str, Sequence[Any]]] = [("DELETE FROM facet_counts", ())]
    for inc_adult in (0, 1):
        where_adult = "t.is_adult = 0" if inc_adult == 0 else "1 = 1"
        stmts.extend(
            [
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'kind', t.kind, ?, COUNT(*) FROM titles t WHERE {where_adult} GROUP BY t.kind""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'category', je.value, ?, COUNT(*) FROM titles t, json_each(t.category_tags_json) je
                        WHERE {where_adult} AND json_valid(t.category_tags_json) AND je.value != '' GROUP BY je.value""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'genre', je.value, ?, COUNT(*) FROM titles t, json_each(t.genres_json) je
                        WHERE {where_adult} AND json_valid(t.genres_json) AND je.value != '' GROUP BY je.value""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'subgenre', je.value, ?, COUNT(*) FROM titles t, json_each(t.subgenres_json) je
                        WHERE {where_adult} AND json_valid(t.subgenres_json) AND je.value != '' GROUP BY je.value""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'language', t.original_language, ?, COUNT(*) FROM titles t
                        WHERE {where_adult} AND t.original_language IS NOT NULL AND t.original_language != ''
                        GROUP BY t.original_language""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'country', je.value, ?, COUNT(*) FROM titles t, json_each(t.origin_countries_json) je
                        WHERE {where_adult} AND json_valid(t.origin_countries_json) AND je.value != '' GROUP BY je.value""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'provider_' || tp.country, tp.provider_name, ?, COUNT(DISTINCT tp.uid)
                        FROM title_providers tp JOIN titles t ON t.uid = tp.uid
                        WHERE {where_adult} GROUP BY tp.country, tp.provider_name""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'cert_' || tc.country, tc.cert, ?, COUNT(DISTINCT tc.uid)
                        FROM title_certs tc JOIN titles t ON t.uid = tc.uid
                        WHERE {where_adult} GROUP BY tc.country, tc.cert""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'award', ta.body, ?, COUNT(DISTINCT ta.uid)
                        FROM title_awards ta JOIN titles t ON t.uid = ta.uid
                        WHERE {where_adult} GROUP BY ta.body""",
                    (inc_adult,),
                ),
                (
                    f"""INSERT OR IGNORE INTO facet_counts (facet_key, value, include_adult, total)
                        SELECT 'studio', c.name, ?, COUNT(DISTINCT tc.uid)
                        FROM title_companies tc
                        JOIN companies c ON c.company_id = tc.company_id AND c.company_type = 'studio'
                        JOIN titles t ON t.uid = tc.uid
                        WHERE {where_adult} GROUP BY c.name""",
                    (inc_adult,),
                ),
            ]
        )
    return stmts


def _to_hrana_arg(val: Any) -> Dict[str, Any]:
    if val is None:
        return {"type": "null"}
    if isinstance(val, bool):
        return {"type": "integer", "value": "1" if val else "0"}
    if isinstance(val, int):
        return {"type": "integer", "value": str(val)}
    if isinstance(val, float):
        return {"type": "float", "value": val}
    return {"type": "text", "value": str(val)}


class TursoHttpClient:
    """Zero-extra-driver client for Turso's /v2/pipeline HTTP API with retry backoff."""

    def __init__(self, database_url: str, auth_token: str) -> None:
        import requests

        self._session = requests.Session()
        self._endpoint = turso_http_url(database_url) + "/v2/pipeline"
        self._headers = {
            "Authorization": f"Bearer {auth_token}",
            "Content-Type": "application/json",
        }

    def execute_batch(self, statements: Sequence[Tuple[str, Sequence[Any]]], retries: int = 3) -> None:
        if not statements:
            return
        reqs: List[Dict[str, Any]] = [
            {"type": "execute", "stmt": {"sql": sql, "args": [_to_hrana_arg(a) for a in args]}}
            for sql, args in statements
        ]
        reqs.append({"type": "close"})

        last_err: Optional[Exception] = None
        for attempt in range(retries):
            try:
                resp = self._session.post(self._endpoint, headers=self._headers, json={"requests": reqs}, timeout=90)
                if resp.status_code >= 500 or resp.status_code == 429:
                    last_err = RuntimeError(f"Turso HTTP {resp.status_code}: {resp.text[:200]}")
                    time.sleep(1.5 * (attempt + 1))
                    continue
                if resp.status_code >= 400:
                    raise RuntimeError(f"Turso pipeline HTTP {resp.status_code}: {resp.text[:300]}")
                payload = resp.json()
                for res in payload.get("results", []):
                    if res.get("type") == "error":
                        raise RuntimeError(f"Turso SQL error: {res.get('error')}")
                return
            except RuntimeError:
                raise
            except Exception as exc:
                last_err = exc
                time.sleep(1.5 * (attempt + 1))
        if last_err:
            raise last_err

    def fetch_rows(self, sql: str, args: Sequence[Any] = ()) -> List[Dict[str, Any]]:
        reqs = [{"type": "execute", "stmt": {"sql": sql, "args": [_to_hrana_arg(a) for a in args]}}, {"type": "close"}]
        resp = self._session.post(self._endpoint, headers=self._headers, json={"requests": reqs}, timeout=30)
        if resp.status_code >= 400:
            return []
        results = resp.json().get("results", [])
        if not results or results[0].get("type") != "ok":
            return []
        result = results[0]["response"]["result"]
        cols = [c["name"] for c in result.get("cols", [])]
        return [{cols[i]: cell.get("value") for i, cell in enumerate(row)} for row in result.get("rows", [])]

    def fetch_scalar(self, sql: str) -> Optional[Any]:
        rows = self.fetch_rows(sql)
        if not rows:
            return None
        return next(iter(rows[0].values()), None)


def download_imdb_datasets(target_dir: pathlib.Path, include_credits: bool = True) -> None:
    import requests

    target_dir.mkdir(parents=True, exist_ok=True)
    files = ["title.basics.tsv.gz", "title.ratings.tsv.gz"]
    if include_credits:
        files.extend(["title.principals.tsv.gz", "name.basics.tsv.gz"])

    for name in files:
        dest = target_dir / name
        url = f"https://datasets.imdbws.com/{name}"
        print(f"[imdb] Downloading {name} ...")
        with requests.get(url, stream=True, timeout=300) as r:
            r.raise_for_status()
            with dest.open("wb") as fh:
                for chunk in r.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        fh.write(chunk)


def transform_imdb_with_duckdb(
    imdb_dir: pathlib.Path,
    min_votes: int = 1000,
    max_rows: Optional[int] = None,
    include_credits: bool = True,
    rules_path: Optional[pathlib.Path] = None,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], float]:
    """
    Loads IMDb TSV exports via DuckDB, keeps isAdult=1 rows, filters out
    tvEpisode/videoGame/video noise, extracts capped top-12 cast + core crew.
    """
    import duckdb  # type: ignore

    rules = load_subgenre_rules(rules_path)
    basics = str(imdb_dir / "title.basics.tsv.gz")
    ratings = str(imdb_dir / "title.ratings.tsv.gz")
    limit_sql = f"LIMIT {int(max_rows)}" if max_rows else ""

    con = duckdb.connect(database=":memory:")
    con.execute(
        f"""
        CREATE TEMP TABLE selected_titles AS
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
    )
    rows = con.execute("SELECT * FROM selected_titles").fetchall()

    records: List[Dict[str, Any]] = []
    for row in rows:
        tconst, ttype, title, orig_title, is_adult, start_y, end_y, runtime, genres_raw, avg_r, votes = row
        kind = normalize_kind(str(ttype))
        if not kind:
            continue
        genres = [g.strip() for g in str(genres_raw or "").split(",") if g.strip() and g.strip() != "\\N"]
        subgenres = derive_subgenres(genres, [], rules)
        pacing, tone = estimate_pacing_tone(genres, subgenres, rules)
        adult_flag = 1 if (is_adult == 1) else 0
        is_tv = kind in {"series", "miniseries"}
        cat_tags = derive_category_tags(genres, [], is_tv, original_title=orig_title, title=title)

        records.append(
            {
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

    credits_out: List[Dict[str, Any]] = []
    principals_path = imdb_dir / "title.principals.tsv.gz"
    names_path = imdb_dir / "name.basics.tsv.gz"
    if include_credits and principals_path.exists() and names_path.exists():
        print("[imdb] Extracting capped top-12 cast + core crew via DuckDB ...")
        credit_rows = con.execute(
            f"""
            SELECT
                p.tconst,
                p.nconst,
                n.primaryName,
                p.category,
                p.characters,
                TRY_CAST(p.ordering AS INTEGER) AS ord
            FROM read_csv('{principals_path}', delim='\\t', header=true, quote='', nullstr='\\N', ignore_errors=true) p
            JOIN selected_titles s ON p.tconst = s.tconst
            JOIN read_csv('{names_path}', delim='\\t', header=true, quote='', nullstr='\\N', ignore_errors=true) n
                ON p.nconst = n.nconst
            WHERE (
                LOWER(p.category) IN ('director', 'writer', 'composer', 'cinematographer')
                OR (LOWER(p.category) IN ('actor', 'actress') AND TRY_CAST(p.ordering AS INTEGER) <= {MAX_CAST_PER_TITLE})
            )
              AND n.primaryName IS NOT NULL
              AND n.primaryName != ''
            """
        ).fetchall()
        for tconst, nconst, pname, cat, chars_raw, ord_num in credit_rows:
            role = normalize_credit_role(str(cat))
            if not role:
                continue
            credits_out.append(
                {
                    "imdb_id": str(tconst),
                    "nconst": str(nconst),
                    "name": str(pname).strip(),
                    "role": role,
                    "character_name": parse_character_name(chars_raw),
                    "billing_order": int(ord_num) if ord_num is not None else 99,
                }
            )

    con.close()
    return records, credits_out, estimate_turso_size_mb(len(records), len(credits_out))


def push_titles_bulk(turso: TursoHttpClient, records: Sequence[Dict[str, Any]], rows_per_stmt: int = 25, stmts_per_batch: int = 10) -> None:
    """Packs multiple titles per INSERT statement to push 100k rows cleanly in ~1 min."""
    cols = (
        "imdb_id, kind, category_tags_json, is_adult, title, original_title, "
        "release_year, end_year, runtime_min, imdb_rating, imdb_votes, "
        "weighted_score, hidden_gem_score, pacing_score, tone_score, "
        "genres_json, subgenres_json, updated_at"
    )
    row_ph = "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
    on_conflict = """
        ON CONFLICT(imdb_id) DO UPDATE SET
          title = excluded.title,
          original_title = COALESCE(excluded.original_title, titles.original_title),
          is_adult = excluded.is_adult,
          runtime_min = COALESCE(excluded.runtime_min, titles.runtime_min),
          imdb_rating = excluded.imdb_rating,
          imdb_votes = excluded.imdb_votes,
          weighted_score = excluded.weighted_score,
          hidden_gem_score = excluded.hidden_gem_score,
          genres_json = excluded.genres_json,
          updated_at = CURRENT_TIMESTAMP
    """

    stmts: List[Tuple[str, Sequence[Any]]] = []
    total = len(records)
    for i in range(0, total, rows_per_stmt):
        chunk = records[i : i + rows_per_stmt]
        values_sql = ", ".join([row_ph] * len(chunk))
        sql = f"INSERT INTO titles ({cols}) VALUES {values_sql} {on_conflict}"
        args: List[Any] = []
        for r in chunk:
            args.extend(
                [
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
                ]
            )
        stmts.append((sql, args))
        if len(stmts) >= stmts_per_batch:
            turso.execute_batch(stmts)
            stmts = []
            done = min(i + rows_per_stmt, total)
            if done % 5000 == 0 or done == total:
                print(f"[turso] Upserted titles: {done:,} / {total:,}")
    if stmts:
        turso.execute_batch(stmts)
        print(f"[turso] Upserted titles: {total:,} / {total:,}")


def build_credits_insert_sql(row_count: int) -> str:
    ph = ", ".join(["(?, ?, ?, ?, ?)"] * row_count)
    return f"""
        WITH v(imdb_id, pname, role, char_name, billing) AS (VALUES {ph})
        INSERT OR IGNORE INTO title_credits (uid, person_id, role, character_name, billing_order)
        SELECT t.uid, p.person_id, v.role, v.char_name, v.billing
        FROM v
        JOIN titles t ON t.imdb_id = v.imdb_id
        JOIN people p ON p.name = v.pname
    """


def push_credits_bulk(turso: TursoHttpClient, credits: Sequence[Dict[str, Any]]) -> None:
    if not credits:
        return
    # 1. Dedupe unique people and bulk insert
    people_map: Dict[str, str] = {}
    for cr in credits:
        if cr["name"] not in people_map:
            people_map[cr["name"]] = cr["nconst"]
    people_list = list(people_map.items())
    print(f"[turso] Upserting {len(people_list):,} unique people ...")

    p_stmts: List[Tuple[str, Sequence[Any]]] = []
    for i in range(0, len(people_list), 80):
        chunk = people_list[i : i + 80]
        ph = ", ".join(["(?, ?)"] * len(chunk))
        sql = f"INSERT OR IGNORE INTO people (name, imdb_nconst) VALUES {ph}"
        args: List[Any] = []
        for name, nconst in chunk:
            args.extend([name, nconst])
        p_stmts.append((sql, args))
        if len(p_stmts) >= 10:
            turso.execute_batch(p_stmts)
            p_stmts = []
    if p_stmts:
        turso.execute_batch(p_stmts)

    # 2. Link title_credits via single joined VALUES statement (50 credits/stmt)
    print(f"[turso] Linking {len(credits):,} capped cast/crew credits ...")
    c_stmts: List[Tuple[str, Sequence[Any]]] = []
    total = len(credits)
    for i in range(0, total, 50):
        chunk = credits[i : i + 50]
        sql = build_credits_insert_sql(len(chunk))
        args = []
        for cr in chunk:
            args.extend([cr["imdb_id"], cr["name"], cr["role"], cr["character_name"], cr["billing_order"]])
        c_stmts.append((sql, args))
        if len(c_stmts) >= 10:
            turso.execute_batch(c_stmts)
            c_stmts = []
            done = min(i + 50, total)
            if done % 50000 == 0 or done == total:
                print(f"[turso] Linked credits: {done:,} / {total:,}")
    if c_stmts:
        turso.execute_batch(c_stmts)
        print(f"[turso] Linked credits: {total:,} / {total:,}")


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


def enrich_tmdb_metadata(
    turso: TursoHttpClient,
    tmdb_api_key: str,
    rules: Dict[str, Any],
    limit: int = 1000,
) -> Tuple[int, int]:
    """
    Resumable enrichment from TMDB (+ literal watch/providers for IN/US/UK, certs,
    original_language, origin_countries, synopsis, keywords, studios/networks, posters)
    and AniList anime cover URLs. Prioritizes highest-voted rows missing metadata.
    """
    import requests

    rows = turso.fetch_rows(
        """SELECT uid, imdb_id, tmdb_id, anilist_id, kind, genres_json,
                  poster_path, backdrop_path, anilist_cover_url, original_language
           FROM titles
           WHERE (original_language IS NULL AND imdb_id IS NOT NULL)
              OR (anilist_id IS NOT NULL AND anilist_cover_url IS NULL)
           ORDER BY imdb_votes DESC
           LIMIT ?""",
        (int(limit),),
    )
    if not rows:
        return 0, 0

    session_local = threading.local()

    def _get_session() -> requests.Session:
        sess = getattr(session_local, "session", None)
        if sess is None:
            sess = requests.Session()
            session_local.session = sess
        return sess

    def _get_json(sess: requests.Session, url: str) -> Optional[Dict[str, Any]]:
        for attempt in range(2):
            r = sess.get(url, timeout=12)
            if r.status_code == 200:
                return r.json()
            if r.status_code == 429 and attempt == 0:
                wait_s = min(4.0, float(r.headers.get("Retry-After", "1.5") or 1.5))
                time.sleep(wait_s)
                continue
            return None
        return None

    def _fetch_one(row: Dict[str, Any]) -> Tuple[int, Optional[Dict[str, Any]], Optional[str]]:
        uid = int(row["uid"])
        imdb_id = row.get("imdb_id")
        tmdb_id = int(row["tmdb_id"]) if row.get("tmdb_id") is not None else None
        anilist_id = int(row["anilist_id"]) if row.get("anilist_id") is not None else None
        kind = str(row.get("kind") or "movie")
        is_tv = kind in {"series", "miniseries"}
        media_type = "tv" if is_tv else "movie"

        try:
            existing_genres = json.loads(str(row.get("genres_json") or "[]"))
            if not isinstance(existing_genres, list):
                existing_genres = []
        except Exception:
            existing_genres = []

        enr: Optional[Dict[str, Any]] = None
        if tmdb_api_key and (not row.get("original_language") or not row.get("poster_path")):
            sess = _get_session()
            try:
                if not tmdb_id and imdb_id:
                    find_payload = _get_json(
                        sess,
                        f"https://api.themoviedb.org/3/find/{imdb_id}?api_key={tmdb_api_key}&external_source=imdb_id",
                    )
                    if find_payload:
                        hits = find_payload.get("tv_results" if is_tv else "movie_results") or []
                        if hits:
                            tmdb_id = int(hits[0]["id"])
                if tmdb_id:
                    data = _get_json(sess, build_tmdb_detail_url(media_type, tmdb_id, tmdb_api_key))
                    if data:
                        enr = extract_tmdb_enrichment(data, is_tv, existing_genres, rules)
            except Exception:
                enr = None

        new_cover: Optional[str] = None
        if anilist_id and not row.get("anilist_cover_url"):
            new_cover = fetch_anilist_cover(anilist_id)

        return uid, enr, new_cover

    stmts: List[Tuple[str, Sequence[Any]]] = []
    tmdb_updated = 0
    anilist_updated = 0
    chunk_size = 100

    with ThreadPoolExecutor(max_workers=8) as pool:
        for start in range(0, len(rows), chunk_size):
            chunk = rows[start : start + chunk_size]
            futures = [pool.submit(_fetch_one, row) for row in chunk]
            for fut in as_completed(futures):
                uid, enr, new_cover = fut.result()
                if enr:
                    tmdb_updated += 1
                    stmts.append(
                        (
                            """UPDATE titles
                               SET tmdb_id = COALESCE(?, tmdb_id),
                                   poster_path = COALESCE(?, poster_path),
                                   backdrop_path = COALESCE(?, backdrop_path),
                                   original_language = COALESCE(?, original_language),
                                   origin_countries_json = CASE WHEN ? != '[]' THEN ? ELSE origin_countries_json END,
                                   synopsis = COALESCE(synopsis, ?),
                                   release_date = COALESCE(release_date, ?),
                                   status = COALESCE(?, status),
                                   tmdb_score = COALESCE(?, tmdb_score),
                                   budget_usd = COALESCE(budget_usd, ?),
                                   revenue_usd = COALESCE(revenue_usd, ?),
                                   roi_ratio = COALESCE(roi_ratio, ?),
                                   collection_id = COALESCE(collection_id, ?),
                                   collection_name = COALESCE(collection_name, ?),
                                   season_count = COALESCE(season_count, ?),
                                   episode_count = COALESCE(episode_count, ?),
                                   subgenres_json = CASE WHEN ? != '[]' THEN ? ELSE subgenres_json END,
                                   category_tags_json = ?,
                                   pacing_score = ?,
                                   tone_score = ?,
                                   updated_at = CURRENT_TIMESTAMP
                               WHERE uid = ?""",
                            (
                                enr["tmdb_id"],
                                enr["poster_path"],
                                enr["backdrop_path"],
                                enr["original_language"],
                                json.dumps(enr["origin_countries"]),
                                json.dumps(enr["origin_countries"]),
                                enr["synopsis"],
                                enr["release_date"],
                                enr["status"],
                                enr["tmdb_score"],
                                enr["budget_usd"],
                                enr["revenue_usd"],
                                enr["roi_ratio"],
                                enr["collection_id"],
                                enr["collection_name"],
                                enr["season_count"],
                                enr["episode_count"],
                                json.dumps(enr["subgenres"]),
                                json.dumps(enr["subgenres"]),
                                json.dumps(enr["category_tags"]),
                                enr["pacing_score"],
                                enr["tone_score"],
                                uid,
                            ),
                        )
                    )
                    for cc, pname, mode in enr["providers"]:
                        stmts.append(
                            (
                                "INSERT OR IGNORE INTO title_providers (uid, country, provider_name, mode) VALUES (?, ?, ?, ?)",
                                (uid, cc, pname, mode),
                            )
                        )
                    for cc, cert in enr["certs"]:
                        stmts.append(
                            (
                                "INSERT OR REPLACE INTO title_certs (uid, country, cert) VALUES (?, ?, ?)",
                                (uid, cc, cert),
                            )
                        )
                    for st_name in enr["studios"]:
                        stmts.append(("INSERT OR IGNORE INTO companies (name, company_type) VALUES (?, 'studio')", (st_name,)))
                        stmts.append(
                            (
                                """INSERT OR IGNORE INTO title_companies (uid, company_id)
                                   SELECT ?, company_id FROM companies WHERE name = ? AND company_type = 'studio'""",
                                (uid, st_name),
                            )
                        )
                    for nw_name in enr["networks"]:
                        stmts.append(("INSERT OR IGNORE INTO companies (name, company_type) VALUES (?, 'network')", (nw_name,)))
                        stmts.append(
                            (
                                """INSERT OR IGNORE INTO title_companies (uid, company_id)
                                   SELECT ?, company_id FROM companies WHERE name = ? AND company_type = 'network'""",
                                (uid, nw_name),
                            )
                        )
                    for kw in enr["keywords"]:
                        stmts.append(("INSERT OR IGNORE INTO tags (label, tag_type) VALUES (?, 'keyword')", (kw,)))
                        stmts.append(
                            (
                                """INSERT OR IGNORE INTO title_tags (uid, tag_id, rank, is_spoiler)
                                   SELECT ?, tag_id, NULL, 0 FROM tags WHERE label = ? AND tag_type = 'keyword'""",
                                (uid, kw),
                            )
                        )

                if new_cover:
                    anilist_updated += 1
                    stmts.append(
                        ("UPDATE titles SET anilist_cover_url = ?, updated_at = CURRENT_TIMESTAMP WHERE uid = ?", (new_cover, uid))
                    )

                if len(stmts) >= 200:
                    turso.execute_batch(stmts)
                    stmts = []

    if stmts:
        turso.execute_batch(stmts)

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
    parser.add_argument("--include-credits", action="store_true", help="Extract & push top-12 cast + core crew")
    parser.add_argument("--probe-sources", action="store_true", help="Probe TVmaze / Kitsu / Jikan health and log to Turso")
    parser.add_argument("--enrich-images", action="store_true", help="Alias for --enrich-tmdb")
    parser.add_argument("--enrich-tmdb", action="store_true", help="Enrich TMDB lang/providers/certs/synopsis/keywords/posters + AniList")
    parser.add_argument("--enrich-limit", type=int, default=1000, help="Max titles to enrich from TMDB per run (default 1000)")
    parser.add_argument("--recompute-facets", action="store_true", help="Rebuild facet_counts atomically inside Turso")
    parser.add_argument("--push-turso", action="store_true", help="Upsert transformed records into Turso via HTTP pipeline")
    args = parser.parse_args(argv)

    rules_path = pathlib.Path(__file__).parent / "subgenre_map.yaml"
    rules = load_subgenre_rules(rules_path)
    want_enrich = args.enrich_tmdb or args.enrich_images

    if args.download_imdb:
        download_imdb_datasets(args.imdb_dir, include_credits=args.include_credits)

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

    basics_path = args.imdb_dir / "title.basics.tsv.gz"
    records: List[Dict[str, Any]] = []
    credits: List[Dict[str, Any]] = []
    est_mb = 0.0
    adult_count = 0

    if basics_path.exists():
        records, credits, est_mb = transform_imdb_with_duckdb(
            args.imdb_dir,
            min_votes=args.min_votes,
            max_rows=args.max_rows,
            include_credits=args.include_credits,
            rules_path=rules_path,
        )
        adult_count = sum(1 for r in records if r["is_adult"] == 1)
        print(
            f"[etl] Transformed {len(records):,} titles ({adult_count:,} isAdult=1 retained) "
            f"and {len(credits):,} capped credits. Estimated DB size: {est_mb:.1f} MB."
        )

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

        push_titles_bulk(turso, records)
        if args.include_credits and credits:
            push_credits_bulk(turso, credits)

        turso.execute_batch(
            [
                (
                    """UPDATE source_health SET status = 'healthy', record_count = ?, last_sync_at = CURRENT_TIMESTAMP,
                         note = 'Synced IMDb basics, ratings & capped cast/crew' WHERE source = 'imdb'""",
                    (len(records),),
                )
            ]
        )

    if want_enrich and turso:
        tmdb_cnt, ani_cnt = enrich_tmdb_metadata(
            turso, os.environ.get("TMDB_API_KEY", ""), rules=rules, limit=args.enrich_limit
        )
        print(f"[tmdb] Enriched {tmdb_cnt} TMDB titles (lang/IN providers/certs/synopsis/posters) and {ani_cnt} AniList covers.")
        turso.execute_batch(
            [
                (
                    """UPDATE source_health SET status = 'healthy',
                         record_count = (SELECT COUNT(*) FROM titles WHERE tmdb_id IS NOT NULL),
                         last_sync_at = CURRENT_TIMESTAMP,
                         note = 'TMDB metadata, posters & IN/US/UK JustWatch providers'
                       WHERE source = 'tmdb'""",
                    (),
                )
            ]
        )

    if (args.recompute_facets or basics_path.exists() or want_enrich) and turso:
        print("[facets] Recomputing facet_counts atomically in Turso ...")
        turso.execute_batch(build_facet_count_statements())
        total_now = int(turso.fetch_scalar("SELECT COUNT(*) FROM titles") or 0)
        print(f"[facets] Rebuilt facet_counts across {total_now:,} titles.")
        turso.execute_batch(
            [
                (
                    """INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, db_size_mb, notes)
                       VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, 'success', ?, ?, ?)""",
                    (
                        "imdb_full_sync" if basics_path.exists() else ("tmdb_enrich" if want_enrich else "scheduled_probe"),
                        total_now,
                        est_mb if est_mb > 0 else None,
                        f"titles={total_now:,}, credits={len(credits):,}, isAdult={adult_count:,}",
                    ),
                )
            ]
        )
    elif args.probe_sources and turso and not basics_path.exists():
        turso.execute_batch(
            [
                (
                    """INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, notes)
                       VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'scheduled_probe', 'success', 0, ?)""",
                    ("Weekly source health probe completed.",),
                )
            ]
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
