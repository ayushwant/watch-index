import { Hono } from 'hono';
import { CountryCodeSchema, type AnimeCour, type HouseholdEntry, type TitleDetail, type WatchStatus } from '@watchindex/shared';
import type { AppVariables, Env } from '../env.js';
import { hydrateTitleSummaries } from '../hydration.js';

export const titleRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function parseJson<T>(raw: unknown, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

titleRoutes.get('/titles/:uid', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const uid = Number(c.req.param('uid'));
  if (!Number.isInteger(uid) || uid <= 0) {
    return c.json({ error: 'Invalid title uid' }, 400);
  }
  const cQuery = CountryCodeSchema.safeParse(c.req.query('country') ?? user.defaultCountry ?? 'IN');
  const country = cQuery.success ? cQuery.data : 'IN';

  const rowRes = await db.execute({ sql: 'SELECT * FROM titles WHERE uid = ? LIMIT 1', args: [uid] });
  if (!rowRes.rows.length) {
    return c.json({ error: 'Title not found' }, 404);
  }
  const row = rowRes.rows[0] as unknown as Record<string, unknown>;

  const usersRes = await db.execute('SELECT user_id, display_name, email FROM users ORDER BY display_name ASC');
  const householdSize = Math.max(1, usersRes.rows.length);

  const [summary] = await hydrateTitleSummaries(db, [row], country, user.userId, householdSize);

  const [creditsRes, tagsRes, certsRes, provRes, awardsRes, locsRes, coursRes, stateRes, relatedRes] = await Promise.all([
    db.execute({
      sql: `SELECT p.person_id, p.name, tc.role, tc.character_name, tc.billing_order
            FROM title_credits tc
            JOIN people p ON p.person_id = tc.person_id
            WHERE tc.uid = ?
            ORDER BY CASE tc.role WHEN 'director' THEN 1 WHEN 'creator' THEN 2 WHEN 'writer' THEN 3 WHEN 'composer' THEN 4 WHEN 'cinematographer' THEN 5 ELSE 6 END, tc.billing_order ASC`,
      args: [uid],
    }),
    db.execute({
      sql: `SELECT tg.label, tg.tag_type, tt.rank, tt.is_spoiler
            FROM title_tags tt
            JOIN tags tg ON tg.tag_id = tt.tag_id
            WHERE tt.uid = ?
            ORDER BY COALESCE(tt.rank, 0) DESC, tg.label ASC`,
      args: [uid],
    }),
    db.execute({ sql: 'SELECT country, cert FROM title_certs WHERE uid = ?', args: [uid] }),
    db.execute({ sql: 'SELECT country, provider_name, mode FROM title_providers WHERE uid = ? ORDER BY country, provider_name', args: [uid] }),
    db.execute({ sql: 'SELECT body, category, year, result FROM title_awards WHERE uid = ? ORDER BY year DESC', args: [uid] }),
    db.execute({ sql: 'SELECT loc_type, label FROM title_locations WHERE uid = ?', args: [uid] }),
    db.execute({ sql: 'SELECT title, format, season, season_year, episodes, score, relation_order, episodes_json FROM anime_cours WHERE uid = ? ORDER BY relation_order ASC', args: [uid] }),
    db.execute({ sql: 'SELECT user_id, status, rating, is_favorite, progress_ep, note FROM user_title_state WHERE uid = ?', args: [uid] }),
    row.collection_id
      ? db.execute({ sql: 'SELECT * FROM titles WHERE collection_id = ? AND uid != ? AND is_adult = 0 ORDER BY release_year ASC LIMIT 8', args: [Number(row.collection_id), uid] })
      : db.execute({
          sql: `SELECT DISTINCT t.* FROM titles t
                WHERE t.uid != ? AND t.is_adult = 0 AND t.kind = ?
                  AND (EXISTS (SELECT 1 FROM title_credits tc1 JOIN title_credits tc2 ON tc1.person_id = tc2.person_id
                               WHERE tc1.uid = ? AND tc2.uid = t.uid AND tc1.role IN ('director','creator'))
                       OR EXISTS (SELECT 1 FROM json_each(t.genres_json) j1 WHERE j1.value IN (SELECT value FROM json_each(?))))
                ORDER BY COALESCE(t.weighted_score, t.imdb_rating, 0) DESC LIMIT 6`,
          args: [uid, String(row.kind), uid, String(row.genres_json ?? '[]')],
        }),
  ]);

  const allCerts: Record<string, string> = {};
  for (const r of certsRes.rows) allCerts[String(r.country)] = String(r.cert);

  const allProviders: Record<string, Array<{ name: string; mode: string }>> = {};
  for (const r of provRes.rows) {
    const cc = String(r.country);
    const arr = allProviders[cc] ?? [];
    arr.push({ name: String(r.provider_name), mode: String(r.mode) });
    allProviders[cc] = arr;
  }

  const stateByUser = new Map<string, Record<string, unknown>>();
  for (const r of stateRes.rows) stateByUser.set(String(r.user_id), r as unknown as Record<string, unknown>);

  const household: HouseholdEntry[] = usersRes.rows.map((u) => {
    const st = stateByUser.get(String(u.user_id));
    return {
      userId: String(u.user_id),
      displayName: String(u.display_name),
      email: String(u.email),
      status: st?.status ? (String(st.status) as WatchStatus) : null,
      rating: st?.rating !== null && st?.rating !== undefined ? Number(st.rating) : null,
      isFavorite: Number(st?.is_favorite ?? 0) === 1,
      progressEp: st?.progress_ep !== null && st?.progress_ep !== undefined ? Number(st.progress_ep) : null,
      note: st?.note ? String(st.note) : null,
    };
  });

  const animeCours: AnimeCour[] = coursRes.rows.map((cr) => ({
    title: String(cr.title),
    format: String(cr.format),
    season: cr.season ? String(cr.season) : null,
    seasonYear: cr.season_year !== null && cr.season_year !== undefined ? Number(cr.season_year) : null,
    episodes: cr.episodes !== null && cr.episodes !== undefined ? Number(cr.episodes) : null,
    score: cr.score !== null && cr.score !== undefined ? Number(cr.score) : null,
    relationOrder: Number(cr.relation_order ?? 1),
    episodesList: parseJson(cr.episodes_json, []),
  }));

  const related = await hydrateTitleSummaries(
    db,
    relatedRes.rows as unknown as Array<Record<string, unknown>>,
    country,
    user.userId,
    householdSize,
  );

  const detail: TitleDetail = {
    ...summary,
    synopsis: row.synopsis ? String(row.synopsis) : null,
    budgetUsd: row.budget_usd !== null && row.budget_usd !== undefined ? Number(row.budget_usd) : null,
    revenueUsd: row.revenue_usd !== null && row.revenue_usd !== undefined ? Number(row.revenue_usd) : null,
    roiRatio: row.roi_ratio !== null && row.roi_ratio !== undefined ? Number(row.roi_ratio) : null,
    animeSeason: row.anime_season ? String(row.anime_season) : null,
    demographic: row.demographic ? String(row.demographic) : null,
    sourceMaterial: row.source_material ? String(row.source_material) : null,
    movements: parseJson<string[]>(row.movements_json, []),
    locations: locsRes.rows.map((l) => ({ type: String(l.loc_type), label: String(l.label) })),
    credits: creditsRes.rows.map((cr) => ({
      personId: Number(cr.person_id),
      name: String(cr.name),
      role: String(cr.role),
      characterName: cr.character_name ? String(cr.character_name) : null,
      billingOrder: Number(cr.billing_order ?? 99),
    })),
    tags: tagsRes.rows.map((t) => ({
      label: String(t.label),
      tagType: String(t.tag_type),
      rank: t.rank !== null && t.rank !== undefined ? Number(t.rank) : null,
      isSpoiler: Number(t.is_spoiler ?? 0) === 1,
    })),
    allCerts,
    allProviders,
    awardDetails: awardsRes.rows.map((a) => ({
      body: String(a.body),
      category: String(a.category),
      year: a.year !== null && a.year !== undefined ? Number(a.year) : null,
      result: String(a.result),
    })),
    animeCours,
    household,
    related,
  };

  return c.json(detail);
});

titleRoutes.get('/people', async (c) => {
  const db = c.get('db');
  const q = (c.req.query('q') ?? '').trim();
  const role = (c.req.query('role') ?? '').trim().toLowerCase();

  let res;
  if (!q) {
    // Fast path for unfiltered /people on 900k+ credits: rank top 60 person_ids before joining names/titles
    const roleFilter = role && role !== 'any' ? 'WHERE tc.role = ?' : '';
    const args: Array<string> = role && role !== 'any' ? [role] : [];
    res = await db.execute({
      sql: `WITH top_people AS (
              SELECT tc.person_id,
                     GROUP_CONCAT(DISTINCT tc.role) AS roles,
                     COUNT(DISTINCT tc.uid) AS title_count
              FROM title_credits tc
              ${roleFilter}
              GROUP BY tc.person_id
              ORDER BY title_count DESC
              LIMIT 60
            )
            SELECT p.person_id, p.name, tp.roles, tp.title_count,
                   ROUND(AVG(t.imdb_rating), 2) AS avg_rating,
                   MAX(t.release_year) AS latest_year
            FROM top_people tp
            JOIN people p ON p.person_id = tp.person_id
            JOIN title_credits tc2 ON tc2.person_id = tp.person_id
            JOIN titles t ON t.uid = tc2.uid AND t.is_adult = 0
            GROUP BY p.person_id
            ORDER BY tp.title_count DESC, avg_rating DESC, p.name ASC`,
      args,
    });
  } else {
    const args: Array<string> = [`%${q}%`];
    const roleSql = role && role !== 'any' ? 'AND tc.role = ?' : '';
    if (roleSql) args.push(role);
    res = await db.execute({
      sql: `SELECT p.person_id, p.name,
                   GROUP_CONCAT(DISTINCT tc.role) AS roles,
                   COUNT(DISTINCT tc.uid) AS title_count,
                   ROUND(AVG(t.imdb_rating), 2) AS avg_rating,
                   MAX(t.release_year) AS latest_year
            FROM people p
            JOIN title_credits tc ON tc.person_id = p.person_id
            JOIN titles t ON t.uid = tc.uid AND t.is_adult = 0
            WHERE LOWER(p.name) LIKE LOWER(?) ${roleSql}
            GROUP BY p.person_id
            ORDER BY title_count DESC, avg_rating DESC, p.name ASC
            LIMIT 60`,
      args,
    });
  }

  return c.json({
    people: res.rows.map((r) => ({
      personId: Number(r.person_id),
      name: String(r.name),
      roles: String(r.roles ?? '').split(',').filter(Boolean),
      titleCount: Number(r.title_count),
      avgRating: r.avg_rating !== null && r.avg_rating !== undefined ? Number(r.avg_rating) : null,
      latestYear: r.latest_year !== null && r.latest_year !== undefined ? Number(r.latest_year) : null,
    })),
  });
});

titleRoutes.get('/people/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const personId = Number(c.req.param('id'));
  if (!Number.isInteger(personId) || personId <= 0) {
    return c.json({ error: 'Invalid person id' }, 400);
  }
  const cQuery = CountryCodeSchema.safeParse(c.req.query('country') ?? user.defaultCountry ?? 'IN');
  const country = cQuery.success ? cQuery.data : 'IN';

  const pRes = await db.execute({ sql: 'SELECT person_id, name, imdb_nconst, tmdb_person_id FROM people WHERE person_id = ?', args: [personId] });
  if (!pRes.rows.length) {
    return c.json({ error: 'Person not found' }, 404);
  }

  const usersRes = await db.execute('SELECT COUNT(*) AS cnt FROM users');
  const householdSize = Math.max(1, Number(usersRes.rows[0]?.cnt ?? 1));

  const [titlesRes, collabsRes] = await Promise.all([
    db.execute({
      sql: `SELECT t.*, GROUP_CONCAT(DISTINCT tc.role) AS person_roles
            FROM titles t
            JOIN title_credits tc ON tc.uid = t.uid
            WHERE tc.person_id = ? AND t.is_adult = 0
            GROUP BY t.uid
            ORDER BY COALESCE(t.release_year, 0) DESC, COALESCE(t.imdb_rating, 0) DESC`,
      args: [personId],
    }),
    db.execute({
      sql: `SELECT p2.person_id, p2.name, GROUP_CONCAT(DISTINCT tc2.role) AS roles, COUNT(DISTINCT tc2.uid) AS shared_titles
            FROM title_credits tc1
            JOIN title_credits tc2 ON tc1.uid = tc2.uid AND tc2.person_id != tc1.person_id
            JOIN people p2 ON p2.person_id = tc2.person_id
            WHERE tc1.person_id = ?
            GROUP BY p2.person_id
            ORDER BY shared_titles DESC, p2.name ASC
            LIMIT 12`,
      args: [personId],
    }),
  ]);

  const filmography = await hydrateTitleSummaries(
    db,
    titlesRes.rows as unknown as Array<Record<string, unknown>>,
    country,
    user.userId,
    householdSize,
  );
  const rolesMap = new Map<number, string[]>();
  for (const r of titlesRes.rows) {
    rolesMap.set(Number(r.uid), String(r.person_roles ?? '').split(',').filter(Boolean));
  }

  const p = pRes.rows[0];
  return c.json({
    person: {
      personId: Number(p.person_id),
      name: String(p.name),
      imdbNconst: p.imdb_nconst ? String(p.imdb_nconst) : null,
      tmdbPersonId: p.tmdb_person_id !== null && p.tmdb_person_id !== undefined ? Number(p.tmdb_person_id) : null,
    },
    collaborators: collabsRes.rows.map((cr) => ({
      personId: Number(cr.person_id),
      name: String(cr.name),
      roles: String(cr.roles ?? '').split(',').filter(Boolean),
      sharedTitles: Number(cr.shared_titles),
    })),
    filmography: filmography.map((f) => ({ ...f, personRoles: rolesMap.get(f.uid) ?? [] })),
  });
});

titleRoutes.get('/franchises', async (c) => {
  const db = c.get('db');
  const res = await db.execute(
    `SELECT collection_id, collection_name, COUNT(*) AS title_count,
            MIN(release_year) AS start_year, MAX(release_year) AS end_year,
            ROUND(AVG(imdb_rating), 2) AS avg_rating,
            SUM(COALESCE(runtime_min, 0)) AS total_min
     FROM titles
     WHERE collection_id IS NOT NULL AND collection_name IS NOT NULL AND is_adult = 0
     GROUP BY collection_id, collection_name
     ORDER BY title_count DESC, avg_rating DESC`,
  );

  return c.json({
    franchises: res.rows.map((r) => ({
      collectionId: Number(r.collection_id),
      name: String(r.collection_name),
      titleCount: Number(r.title_count),
      startYear: r.start_year !== null ? Number(r.start_year) : null,
      endYear: r.end_year !== null ? Number(r.end_year) : null,
      avgRating: r.avg_rating !== null ? Number(r.avg_rating) : null,
      totalMinutes: Number(r.total_min ?? 0),
    })),
  });
});

titleRoutes.get('/franchises/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const cQuery = CountryCodeSchema.safeParse(c.req.query('country') ?? user.defaultCountry ?? 'IN');
  const country = cQuery.success ? cQuery.data : 'IN';

  const usersRes = await db.execute('SELECT COUNT(*) AS cnt FROM users');
  const householdSize = Math.max(1, Number(usersRes.rows[0]?.cnt ?? 1));

  const res = await db.execute({
    sql: 'SELECT * FROM titles WHERE collection_id = ? AND is_adult = 0 ORDER BY release_year ASC, uid ASC',
    args: [id],
  });
  if (!res.rows.length) {
    return c.json({ error: 'Franchise not found' }, 404);
  }
  const items = await hydrateTitleSummaries(
    db,
    res.rows as unknown as Array<Record<string, unknown>>,
    country,
    user.userId,
    householdSize,
  );
  return c.json({
    collectionId: id,
    name: String(res.rows[0].collection_name ?? 'Collection'),
    titles: items,
  });
});
