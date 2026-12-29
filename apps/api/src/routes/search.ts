import { Hono } from 'hono';
import { FilterASTSchema, parseDsl, type FacetBucket, type SearchResponse, type TitleCardSummary } from '@watchindex/shared';
import type { AppVariables, Env } from '../env.js';
import { buildFilterQuery } from '../sql-builder.js';
import { hydrateTitleSummaries } from '../hydration.js';

export const searchRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const CARD_COLUMNS = `t.uid, t.kind, t.category_tags_json, t.is_adult, t.title, t.original_title,
  t.release_year, t.runtime_min, t.episode_count, t.total_binge_min, t.imdb_rating, t.imdb_votes,
  t.hidden_gem_score, t.original_language, t.genres_json, t.is_bw, t.poster_path,
  t.backdrop_path, t.anilist_cover_url`;
const SUMMARY_COLUMNS = `${CARD_COLUMNS}, t.imdb_id, t.tmdb_id, t.anilist_id, t.mal_id, t.status,
  t.release_date, t.end_year, t.season_count, t.tmdb_score, t.anilist_score, t.anilist_favourites,
  t.mal_score, t.rt_score, t.metacritic_score, t.weighted_score, t.pacing_score, t.tone_score,
  t.origin_countries_json, t.subgenres_json, t.collection_id, t.collection_name`;

searchRoutes.post('/search', async (c) => {
  const started = Date.now();
  const db = c.get('db');
  const user = c.get('user');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const rawDsl = typeof body.dsl === 'string' ? body.dsl : null;
  const includeFacets = body.includeFacets !== false;
  const rawFacetKeys = Array.isArray(body.facetKeys)
    ? body.facetKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).map((k) => k.trim())
    : null;
  const rawFilter = typeof body.filter === 'object' && body.filter !== null ? (body.filter as Record<string, unknown>) : {};
  const baseAst = FilterASTSchema.safeParse({
    ...rawFilter,
    country: rawFilter.country ?? user.defaultCountry ?? c.env?.DEFAULT_COUNTRY ?? 'IN',
  });
  if (!baseAst.success) {
    return c.json({ error: 'Invalid filter payload', details: baseAst.error.flatten() }, 400);
  }
  const ast = rawDsl !== null ? parseDsl(rawDsl, baseAst.data) : baseAst.data;

  const built = buildFilterQuery(ast, user.userId);
  const cardsOnly = body.view === 'cards';
  const hitQuery = {
    sql: `SELECT ${cardsOnly ? CARD_COLUMNS : SUMMARY_COLUMNS} FROM titles t ${built.whereSql}
          ORDER BY ${built.orderBySql} LIMIT ? OFFSET ?`,
    args: [...built.args, ...built.orderArgs, built.limit, built.offset],
  };

  if (cardsOnly) {
    const { rows } = await db.execute(hitQuery);
    const hits = await hydrateTitleSummaries(db, rows as unknown as Array<Record<string, unknown>>, ast.country, user.userId, { cardsOnly: true });
    return c.json({
      hits: hits.map((hit): TitleCardSummary => ({
        uid: hit.uid,
        kind: hit.kind,
        categoryTags: hit.categoryTags,
        isAdult: hit.isAdult,
        title: hit.title,
        originalTitle: hit.originalTitle,
        releaseYear: hit.releaseYear,
        runtimeMin: hit.runtimeMin,
        episodeCount: hit.episodeCount,
        totalBingeMin: hit.totalBingeMin,
        imdbRating: hit.imdbRating,
        imdbVotes: hit.imdbVotes,
        hiddenGemScore: hit.hiddenGemScore,
        originalLanguage: hit.originalLanguage,
        cert: hit.cert,
        genres: hit.genres,
        leadCredits: hit.leadCredits,
        studios: hit.studios,
        providers: hit.providers,
        isBw: hit.isBw,
        posterPath: hit.posterPath,
        backdropPath: hit.backdropPath,
        anilistCoverUrl: hit.anilistCoverUrl,
        me: { status: hit.me.status },
      })),
    });
  }

  const queries: Array<{ sql: string; args: typeof built.args }> = [
    {
      sql: `SELECT COUNT(*) AS total FROM titles t ${built.whereSql}`,
      args: built.args,
    },
    hitQuery,
  ];
  let facetIdx = -1;
  if (includeFacets) {
    facetIdx = queries.length;
    if (rawFacetKeys && rawFacetKeys.length > 0) {
      const ph = rawFacetKeys.map(() => '?').join(', ');
      queries.push({
        sql: `SELECT facet_key, value, total FROM facet_counts WHERE include_adult = ? AND facet_key IN (${ph}) ORDER BY total DESC, value ASC`,
        args: [ast.includeAdult ? 1 : 0, ...rawFacetKeys],
      });
    } else {
      queries.push({
        sql: 'SELECT facet_key, value, total FROM facet_counts WHERE include_adult = ? ORDER BY total DESC, value ASC',
        args: [ast.includeAdult ? 1 : 0],
      });
    }
  }
  let exactIdx = -1;
  if (built.hasOrLogic) {
    exactIdx = queries.length;
    queries.push({
      sql: `SELECT COUNT(*) AS exact FROM titles t ${built.exactWhereSql}`,
      args: built.exactArgs,
    });
  }

  const batchRes = await db.batch(queries, 'read');
  const countRes = batchRes[0];
  const rowsRes = batchRes[1];
  const facetsRes = facetIdx >= 0 ? batchRes[facetIdx] : null;
  const exactRes = exactIdx >= 0 ? batchRes[exactIdx] : null;

  const hits = await hydrateTitleSummaries(
    db,
    rowsRes.rows as unknown as Array<Record<string, unknown>>,
    ast.country,
    user.userId,
  );

  const facets: Record<string, FacetBucket[]> = {};
  if (facetsRes) {
    for (const row of facetsRes.rows) {
      const key = String(row.facet_key);
      const list = facets[key] ?? [];
      list.push({ value: String(row.value), count: Number(row.total) });
      facets[key] = list;
    }
  }

  const totalHits = Number(countRes.rows[0]?.total ?? 0);
  const exactMatchCount = exactRes ? Number(exactRes.rows[0]?.exact ?? totalHits) : undefined;

  const response: SearchResponse = {
    meta: {
      totalHits,
      ...(exactMatchCount !== undefined ? { exactMatchCount } : {}),
      page: ast.page,
      perPage: ast.perPage,
      searchMs: Math.max(1, Date.now() - started),
      snapshotVersion: c.env?.SNAPSHOT_VERSION ?? '2026.12.27-seed',
    },
    hits,
    facets,
  };
  return c.json(response);
});

searchRoutes.post('/random', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const astParsed = FilterASTSchema.safeParse(body.filter ?? body ?? {});
  const ast = astParsed.success ? astParsed.data : FilterASTSchema.parse({});
  const built = buildFilterQuery({ ...ast, page: 1, perPage: 1 }, user.userId);

  const res = await db.execute({
    sql: `SELECT t.* FROM titles t ${built.whereSql} ORDER BY RANDOM() LIMIT 1`,
    args: built.args,
  });
  if (!res.rows.length) {
    return c.json({ hit: null });
  }
  const [hit] = await hydrateTitleSummaries(
    db,
    res.rows as unknown as Array<Record<string, unknown>>,
    ast.country,
    user.userId,
  );
  return c.json({ hit });
});

searchRoutes.get('/facets/:field/suggest', async (c) => {
  const db = c.get('db');
  const field = c.req.param('field').toLowerCase();
  const q = (c.req.query('q') ?? '').trim();
  const like = `%${q}%`;

  if (field === 'people' || field === 'person' || field === 'dir') {
    const res = await db.execute({
      sql: `SELECT p.name AS value, COUNT(DISTINCT tc.uid) AS count
            FROM people p
            LEFT JOIN title_credits tc ON tc.person_id = p.person_id
            WHERE LOWER(p.name) LIKE LOWER(?)
            GROUP BY p.person_id
            ORDER BY count DESC, p.name ASC
            LIMIT 20`,
      args: [like],
    });
    return c.json({ suggestions: res.rows.map((r) => ({ value: String(r.value), count: Number(r.count) })) });
  }

  if (field === 'studio' || field === 'network') {
    const res = await db.execute({
      sql: `SELECT c.name AS value, COUNT(DISTINCT tc.uid) AS count
            FROM companies c
            LEFT JOIN title_companies tc ON tc.company_id = c.company_id
            WHERE c.company_type = ? AND LOWER(c.name) LIKE LOWER(?)
            GROUP BY c.company_id
            ORDER BY count DESC, c.name ASC
            LIMIT 20`,
      args: [field, like],
    });
    return c.json({ suggestions: res.rows.map((r) => ({ value: String(r.value), count: Number(r.count) })) });
  }

  if (field === 'tag') {
    const res = await db.execute({
      sql: `SELECT tg.label AS value, COUNT(DISTINCT tt.uid) AS count
            FROM tags tg
            LEFT JOIN title_tags tt ON tt.tag_id = tg.tag_id
            WHERE LOWER(tg.label) LIKE LOWER(?)
            GROUP BY tg.tag_id
            ORDER BY count DESC, tg.label ASC
            LIMIT 20`,
      args: [like],
    });
    return c.json({ suggestions: res.rows.map((r) => ({ value: String(r.value), count: Number(r.count) })) });
  }

  const res = await db.execute({
    sql: `SELECT value, total AS count FROM facet_counts
          WHERE facet_key = ? AND include_adult = 0 AND LOWER(value) LIKE LOWER(?)
          ORDER BY total DESC, value ASC
          LIMIT 20`,
    args: [field, like],
  });
  return c.json({ suggestions: res.rows.map((r) => ({ value: String(r.value), count: Number(r.count) })) });
});
