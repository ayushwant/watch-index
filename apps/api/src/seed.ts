import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type Client } from '@libsql/client';
import { SEED_SOURCE_HEALTH, SEED_TITLES, SEED_USERS, parseDsl } from '@watchindex/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const map: Record<string, string> = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    map[key] = val;
  }
  return map;
}

function calcWeighted(imdb: number, votes: number): number {
  const C = 7.0;
  const m = 25000;
  return +((votes / (votes + m)) * imdb + (m / (votes + m)) * C).toFixed(2);
}

function calcHiddenGem(imdb: number, votes: number): number {
  const votePenalty = Math.log10(Math.max(100, votes));
  return +Math.min(100, Math.max(0, (imdb - 5.2) * 28 - Math.max(0, votePenalty - 4.2) * 14)).toFixed(1);
}

export async function runSchemaAndSeed(db: Client): Promise<{ titles: number; adult: number }> {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await db.executeMultiple(schemaSql);

  // Seed sample user profiles (strictly private individual accounts)
  for (const u of SEED_USERS) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO users (
              user_id, email, display_name, role, default_country,
              theme_mode, color_palette, archival_plates_only,
              theme_accent, theme_page, theme_adaptive, theme_strength, theme_image_color
            ) VALUES (?, ?, ?, ?, ?, 'light', 'catalog-blue', 0, '#2c5ab0', '#f6f8fb', 0, 22, '')`,
      args: [u.userId, u.email, u.displayName, u.role, u.defaultCountry],
    });
  }

  // Deterministic IDs for collections, people, tags, companies
  const collectionMap = new Map<string, number>();
  let nextCollectionId = 1;
  const personMap = new Map<string, number>();
  let nextPersonId = 1;
  const tagMap = new Map<string, number>();
  let nextTagId = 1;
  const companyMap = new Map<string, number>();
  let nextCompanyId = 1;

  for (const t of SEED_TITLES) {
    let collectionId: number | null = null;
    if (t.collectionName) {
      if (!collectionMap.has(t.collectionName)) {
        collectionMap.set(t.collectionName, nextCollectionId++);
      }
      collectionId = collectionMap.get(t.collectionName) ?? null;
    }

    const totalBingeMin = t.episodeCount ? t.episodeCount * t.runtimeMin : t.runtimeMin;
    const roiRatio = t.budgetUsd && t.revenueUsd ? +(t.revenueUsd / t.budgetUsd).toFixed(2) : null;
    const weighted = calcWeighted(t.imdbRating, t.imdbVotes);
    const gem = calcHiddenGem(t.imdbRating, t.imdbVotes);

    await db.execute({
      sql: `INSERT OR REPLACE INTO titles (
              uid, imdb_id, tmdb_id, anilist_id, mal_id, kind, category_tags_json, is_adult, status,
              title, original_title, synopsis, release_date, release_year, end_year,
              runtime_min, season_count, episode_count, total_binge_min,
              imdb_rating, imdb_votes, tmdb_score, anilist_score, anilist_favourites, mal_score,
              rt_score, metacritic_score, weighted_score, hidden_gem_score,
              pacing_score, tone_score, original_language, origin_countries_json,
              genres_json, subgenres_json, movements_json, anime_season, demographic, source_material,
              budget_usd, revenue_usd, roi_ratio, is_bw, collection_id, collection_name,
              poster_path, backdrop_path, anilist_cover_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        t.uid, t.imdbId, t.tmdbId, t.anilistId ?? null, t.malId ?? null, t.kind,
        JSON.stringify(t.categoryTags), t.isAdult ? 1 : 0, t.status,
        t.title, t.originalTitle ?? null, t.synopsis, t.releaseDate, t.releaseYear, t.endYear ?? null,
        t.runtimeMin, t.seasonCount ?? null, t.episodeCount ?? null, totalBingeMin,
        t.imdbRating, t.imdbVotes, t.tmdbScore ?? null, t.anilistScore ?? null, t.anilistFavourites ?? 0, t.malScore ?? null,
        t.rtScore ?? null, t.metacriticScore ?? null, weighted, gem,
        t.pacingScore ?? 50, t.toneScore ?? 50, t.originalLanguage, JSON.stringify(t.originCountries),
        JSON.stringify(t.genres), JSON.stringify(t.subgenres), JSON.stringify(t.movements ?? []),
        t.animeSeason ?? null, t.demographic ?? null, t.sourceMaterial ?? null,
        t.budgetUsd ?? null, t.revenueUsd ?? null, roiRatio, t.isBw ? 1 : 0, collectionId, t.collectionName ?? null,
        t.posterPath ?? null, t.backdropPath ?? null, t.anilistCoverUrl ?? null,
      ],
    });

    // Credits
    for (let i = 0; i < t.credits.length; i++) {
      const cr = t.credits[i];
      let personId = personMap.get(cr.name);
      if (!personId) {
        personId = nextPersonId++;
        personMap.set(cr.name, personId);
        await db.execute({
          sql: 'INSERT OR IGNORE INTO people (person_id, name) VALUES (?, ?)',
          args: [personId, cr.name],
        });
      }
      await db.execute({
        sql: `INSERT OR REPLACE INTO title_credits (uid, person_id, role, character_name, billing_order)
              VALUES (?, ?, ?, ?, ?)`,
        args: [t.uid, personId, cr.role, cr.characterName ?? null, cr.billingOrder ?? i + 1],
      });
    }

    // Tags
    for (const tg of t.tags) {
      const key = `${tg.label}|${tg.tagType}`;
      let tagId = tagMap.get(key);
      if (!tagId) {
        tagId = nextTagId++;
        tagMap.set(key, tagId);
        await db.execute({
          sql: 'INSERT OR IGNORE INTO tags (tag_id, label, tag_type) VALUES (?, ?, ?)',
          args: [tagId, tg.label, tg.tagType],
        });
      }
      await db.execute({
        sql: 'INSERT OR REPLACE INTO title_tags (uid, tag_id, rank, is_spoiler) VALUES (?, ?, ?, ?)',
        args: [t.uid, tagId, tg.rank ?? null, tg.isSpoiler ? 1 : 0],
      });
    }

    // Studios & Networks
    for (const st of t.studios) {
      const key = `${st}|studio`;
      let companyId = companyMap.get(key);
      if (!companyId) {
        companyId = nextCompanyId++;
        companyMap.set(key, companyId);
        await db.execute({
          sql: 'INSERT OR IGNORE INTO companies (company_id, name, company_type) VALUES (?, ?, ?)',
          args: [companyId, st, 'studio'],
        });
      }
      await db.execute({
        sql: 'INSERT OR IGNORE INTO title_companies (uid, company_id) VALUES (?, ?)',
        args: [t.uid, companyId],
      });
    }
    for (const nw of t.networks ?? []) {
      const key = `${nw}|network`;
      let companyId = companyMap.get(key);
      if (!companyId) {
        companyId = nextCompanyId++;
        companyMap.set(key, companyId);
        await db.execute({
          sql: 'INSERT OR IGNORE INTO companies (company_id, name, company_type) VALUES (?, ?, ?)',
          args: [companyId, nw, 'network'],
        });
      }
      await db.execute({
        sql: 'INSERT OR IGNORE INTO title_companies (uid, company_id) VALUES (?, ?)',
        args: [t.uid, companyId],
      });
    }

    // Certifications
    for (const [country, cert] of Object.entries(t.certs)) {
      await db.execute({
        sql: 'INSERT OR REPLACE INTO title_certs (uid, country, cert) VALUES (?, ?, ?)',
        args: [t.uid, country, cert],
      });
    }

    // Streaming providers (reset per title to keep idempotent)
    await db.execute({ sql: 'DELETE FROM title_providers WHERE uid = ?', args: [t.uid] });
    for (const [country, provs] of Object.entries(t.providers)) {
      for (const p of provs) {
        await db.execute({
          sql: 'INSERT OR IGNORE INTO title_providers (uid, country, provider_name, mode) VALUES (?, ?, ?, ?)',
          args: [t.uid, country, p.name, p.mode],
        });
      }
    }

    // Awards
    await db.execute({ sql: 'DELETE FROM title_awards WHERE uid = ?', args: [t.uid] });
    for (const a of t.awards ?? []) {
      await db.execute({
        sql: 'INSERT INTO title_awards (uid, body, category, year, result) VALUES (?, ?, ?, ?, ?)',
        args: [t.uid, a.body, a.category, a.year, a.result],
      });
    }

    // Locations
    await db.execute({ sql: 'DELETE FROM title_locations WHERE uid = ?', args: [t.uid] });
    for (const l of t.locations ?? []) {
      await db.execute({
        sql: 'INSERT INTO title_locations (uid, loc_type, label) VALUES (?, ?, ?)',
        args: [t.uid, l.type, l.label],
      });
    }

    // Anime Cours
    await db.execute({ sql: 'DELETE FROM anime_cours WHERE uid = ?', args: [t.uid] });
    let order = 1;
    for (const cr of t.animeCours ?? []) {
      await db.execute({
        sql: `INSERT INTO anime_cours (uid, title, format, season, season_year, episodes, score, relation_order, episodes_json)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [t.uid, cr.title, cr.format, cr.season, cr.seasonYear, cr.episodes, cr.score, order++, JSON.stringify(cr.episodesList ?? [])],
      });
    }
  }

  // Recompute facet_counts for both include_adult = 0 and 1
  await db.execute('DELETE FROM facet_counts');
  for (const incAdult of [0, 1]) {
    const subset = SEED_TITLES.filter((t) => incAdult === 1 || !t.isAdult);
    const counters = new Map<string, number>();
    const bump = (key: string, val: string) => {
      const k = `${key}||${val}`;
      counters.set(k, (counters.get(k) ?? 0) + 1);
    };

    for (const t of subset) {
      bump('kind', t.kind);
      for (const c of t.categoryTags) bump('category', c);
      for (const g of t.genres) bump('genre', g);
      for (const s of t.subgenres) bump('subgenre', s);
      bump('language', t.originalLanguage);
      for (const ct of t.originCountries) bump('country', ct);
      if (t.demographic) bump('demographic', t.demographic);
      if (t.sourceMaterial) bump('source', t.sourceMaterial);
      for (const p of t.providers.IN ?? []) bump('provider_IN', p.name);
      for (const p of t.providers.US ?? []) bump('provider_US', p.name);
      for (const p of t.providers.UK ?? []) bump('provider_UK', p.name);
      if (t.certs.IN) bump('cert_IN', t.certs.IN);
      if (t.certs.US) bump('cert_US', t.certs.US);
      if (t.certs.UK) bump('cert_UK', t.certs.UK);
      for (const a of t.awards ?? []) bump('award', a.body);
      for (const st of t.studios) bump('studio', st);
    }

    for (const [k, total] of counters.entries()) {
      const [facetKey, value] = k.split('||');
      await db.execute({
        sql: 'INSERT INTO facet_counts (facet_key, value, include_adult, total) VALUES (?, ?, ?, ?)',
        args: [facetKey, value, incAdult, total],
      });
    }
  }

  // Seed source health + initial sync run
  for (const sh of SEED_SOURCE_HEALTH) {
    await db.execute({
      sql: `INSERT OR REPLACE INTO source_health (source, label, status, latency_ms, record_count, last_sync_at, note)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [sh.source, sh.label, sh.status, sh.latencyMs, sh.recordCount, sh.lastSyncAt, sh.note],
    });
  }
  const existingRuns = await db.execute('SELECT COUNT(*) AS cnt FROM sync_runs');
  if (Number(existingRuns.rows[0]?.cnt ?? 0) === 0) {
    await db.execute({
      sql: `INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, db_size_mb, notes)
            VALUES ('2026-12-27T03:00:00Z', '2026-12-27T03:05:00Z', 'seed_bootstrap', 'success', ?, 0.4, 'Initial Screening Room catalog seed (45 titles + 1 isAdult=1 verification entry)')`,
      args: [SEED_TITLES.length],
    });
  }

  // Seed household watch logs
  const sampleStates: Array<[string, number, string | null, number | null, number, number | null, string | null]> = [
    ['u_maya', 1001, 'watched', 9.5, 1, null, 'Unmatched framing and restraint. Keep for autumn screenings.'],
    ['u_maya', 1002, 'plan', null, 0, null, 'Save for late-night rainy weekend.'],
    ['u_theo', 1001, 'watched', 8.5, 0, null, 'Quietly devastating.'],
    ['u_leo', 1001, 'plan', null, 0, null, null],
  ];
  for (const [u, uid, st, r, fav, prog, note] of sampleStates) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO user_title_state (user_id, uid, status, rating, is_favorite, progress_ep, note)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [u, uid, st, r, fav, prog, note],
    });
  }

  // Seed personal Smart Shelves & Lists
  const shelves = [
    { id: 'shf_weeknight_comedy', owner: 'u_maya', name: 'English Comedies ≤ 100m', desc: 'Fast comedies and rom-coms ready for tonight', dsl: 'kind:movie genre:comedy,rom-com max:100 lang:en', pinned: 1 },
    { id: 'shf_anime_canon', owner: 'u_theo', name: 'Top Anime (Spoiler-Safe)', desc: 'High-rated anime series and films with spoiler blur', dsl: 'kind:anime imdb>=8.0', pinned: 1 },
    { id: 'shf_india_hidden', owner: 'u_maya', name: 'Hidden Gems · Unwatched', desc: 'IMDb ≥ 7.6 with focused vote counts', dsl: 'gem:true status:unwatched', pinned: 0 },
  ];
  for (const sh of shelves) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO saved_filters (filter_id, user_id, name, description, query_ast_json, is_pinned)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [sh.id, sh.owner, sh.name, sh.desc, JSON.stringify(parseDsl(sh.dsl)), sh.pinned],
    });
  }

  const lists = [
    { id: 'lst_sunday_noir', owner: 'u_maya', name: 'Sunday Screening · Rain & Neon', desc: 'Late-night moody crime, noir, and longing', vis: 'private', uids: [1001, 1002, 1044] },
    { id: 'lst_quick_laughs', owner: 'u_theo', name: 'Quick Laughs Under 100m', desc: 'Tight runtime comedies to finish in one sitting', vis: 'private', uids: [1037, 1038] },
  ];
  for (const lst of lists) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO lists (list_id, owner_id, name, description, visibility)
            VALUES (?, ?, ?, ?, ?)`,
      args: [lst.id, lst.owner, lst.name, lst.desc, lst.vis],
    });
    let pos = 0;
    for (const uid of lst.uids) {
      if (SEED_TITLES.some((t) => t.uid === uid)) {
        await db.execute({
          sql: 'INSERT OR IGNORE INTO list_items (list_id, uid, position) VALUES (?, ?, ?)',
          args: [lst.id, uid, pos++],
        });
      }
    }
  }

  const adultCount = SEED_TITLES.filter((t) => t.isAdult).length;
  return { titles: SEED_TITLES.length, adult: adultCount };
}

async function main() {
  const useTurso = process.argv.includes('--turso');
  const fileEnv = readEnvFile(path.join(REPO_ROOT, '.env'));

  let db: Client;
  let targetLabel: string;

  if (useTurso) {
    const url = process.env.TURSO_DATABASE_URL || fileEnv.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN || fileEnv.TURSO_AUTH_TOKEN;
    if (!url) {
      throw new Error('TURSO_DATABASE_URL missing in env / .env');
    }
    db = createClient({ url, authToken });
    targetLabel = 'remote Turso database';
  } else {
    const dataDir = path.join(REPO_ROOT, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const dbFile = path.join(dataDir, 'dev.sqlite');
    db = createClient({ url: `file:${dbFile}` });
    targetLabel = `local SQLite (${path.relative(REPO_ROOT, dbFile)})`;
  }

  const res = await runSchemaAndSeed(db);
  console.log(`Seeded ${targetLabel}: ${res.titles} titles (${res.adult} isAdult=1 test record).`);
  db.close();
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
