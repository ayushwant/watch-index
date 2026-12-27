import type { Client, InValue } from '@libsql/client';
import type { CountryCode, TitleSummary, WatchStatus } from '@watchindex/shared';

function parseJsonArray<T = string>(raw: unknown): T[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const val = JSON.parse(raw);
    return Array.isArray(val) ? val : [];
  } catch {
    return [];
  }
}

export async function hydrateTitleSummaries(
  db: Client,
  baseRows: Array<Record<string, unknown>>,
  country: CountryCode,
  userId: string,
  householdSize: number,
): Promise<TitleSummary[]> {
  if (!baseRows.length) return [];
  const uids = baseRows.map((r) => Number(r.uid));
  const ph = uids.map(() => '?').join(', ');
  const uidArgs: InValue[] = uids;

  const [certsRes, provRes, credRes, compRes, awardsRes, statesRes] = await db.batch(
    [
      {
        sql: `SELECT uid, cert FROM title_certs WHERE country = ? AND uid IN (${ph})`,
        args: [country, ...uidArgs],
      },
      {
        sql: `SELECT uid, provider_name, mode FROM title_providers WHERE country = ? AND uid IN (${ph})`,
        args: [country, ...uidArgs],
      },
      {
        sql: `SELECT tc.uid, p.name, tc.role, tc.billing_order
              FROM title_credits tc
              JOIN people p ON p.person_id = tc.person_id
              WHERE tc.uid IN (${ph}) AND tc.role IN ('director', 'creator', 'writer', 'actor', 'voice_actor')
              ORDER BY CASE tc.role WHEN 'director' THEN 1 WHEN 'creator' THEN 2 WHEN 'writer' THEN 3 ELSE 4 END, tc.billing_order ASC`,
        args: uidArgs,
      },
      {
        sql: `SELECT tc.uid, c.name FROM title_companies tc JOIN companies c ON c.company_id = tc.company_id WHERE c.company_type = 'studio' AND tc.uid IN (${ph})`,
        args: uidArgs,
      },
      {
        sql: `SELECT DISTINCT uid, body, result FROM title_awards WHERE uid IN (${ph})`,
        args: uidArgs,
      },
      {
        sql: `SELECT uid, user_id, status, rating, is_favorite, progress_ep, note, updated_at FROM user_title_state WHERE uid IN (${ph})`,
        args: uidArgs,
      },
    ],
    'read',
  );

  const certMap = new Map<number, string>();
  for (const r of certsRes.rows) {
    certMap.set(Number(r.uid), String(r.cert));
  }

  const provMap = new Map<number, Array<{ name: string; mode: string }>>();
  for (const r of provRes.rows) {
    const uid = Number(r.uid);
    const list = provMap.get(uid) ?? [];
    list.push({ name: String(r.provider_name), mode: String(r.mode) });
    provMap.set(uid, list);
  }

  const leadMap = new Map<number, string[]>();
  for (const r of credRes.rows) {
    const uid = Number(r.uid);
    const list = leadMap.get(uid) ?? [];
    const name = String(r.name);
    if (!list.includes(name) && list.length < 3) {
      list.push(name);
      leadMap.set(uid, list);
    }
  }

  const studioMap = new Map<number, string[]>();
  for (const r of compRes.rows) {
    const uid = Number(r.uid);
    const list = studioMap.get(uid) ?? [];
    list.push(String(r.name));
    studioMap.set(uid, list);
  }

  const awardMap = new Map<number, string[]>();
  for (const r of awardsRes.rows) {
    const uid = Number(r.uid);
    const list = awardMap.get(uid) ?? [];
    const tag = `${String(r.body)} ${String(r.result) === 'winner' ? '★' : 'Nom'}`;
    if (!list.includes(tag)) list.push(tag);
    awardMap.set(uid, list);
  }

  const meMap = new Map<number, TitleSummary['me']>();
  const ratingsMap = new Map<number, number[]>();
  const watchedUsersMap = new Map<number, Set<string>>();

  for (const r of statesRes.rows) {
    const uid = Number(r.uid);
    const uId = String(r.user_id);
    const status = r.status ? (String(r.status) as WatchStatus) : null;
    const rating = r.rating !== null && r.rating !== undefined ? Number(r.rating) : null;

    if (rating !== null) {
      const rl = ratingsMap.get(uid) ?? [];
      rl.push(rating);
      ratingsMap.set(uid, rl);
    }
    if (status === 'watched') {
      const ws = watchedUsersMap.get(uid) ?? new Set<string>();
      ws.add(uId);
      watchedUsersMap.set(uid, ws);
    }
    if (uId === userId) {
      meMap.set(uid, {
        status,
        rating,
        isFavorite: Number(r.is_favorite ?? 0) === 1,
        progressEp: r.progress_ep !== null && r.progress_ep !== undefined ? Number(r.progress_ep) : null,
        note: r.note ? String(r.note) : null,
        updatedAt: r.updated_at ? String(r.updated_at) : null,
      });
    }
  }

  return baseRows.map((row) => {
    const uid = Number(row.uid);
    const ratings = ratingsMap.get(uid) ?? [];
    const watchedCount = watchedUsersMap.get(uid)?.size ?? 0;
    const householdAvg = ratings.length
      ? +(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
      : null;

    return {
      uid,
      imdbId: row.imdb_id ? String(row.imdb_id) : null,
      tmdbId: row.tmdb_id !== null && row.tmdb_id !== undefined ? Number(row.tmdb_id) : null,
      anilistId: row.anilist_id !== null && row.anilist_id !== undefined ? Number(row.anilist_id) : null,
      malId: row.mal_id !== null && row.mal_id !== undefined ? Number(row.mal_id) : null,
      kind: String(row.kind) as TitleSummary['kind'],
      categoryTags: parseJsonArray<string>(row.category_tags_json),
      isAdult: Number(row.is_adult ?? 0) === 1,
      status: String(row.status ?? 'Released'),
      title: String(row.title),
      originalTitle: row.original_title ? String(row.original_title) : null,
      releaseDate: row.release_date ? String(row.release_date) : null,
      releaseYear: row.release_year !== null && row.release_year !== undefined ? Number(row.release_year) : null,
      endYear: row.end_year !== null && row.end_year !== undefined ? Number(row.end_year) : null,
      runtimeMin: row.runtime_min !== null && row.runtime_min !== undefined ? Number(row.runtime_min) : null,
      seasonCount: row.season_count !== null && row.season_count !== undefined ? Number(row.season_count) : null,
      episodeCount: row.episode_count !== null && row.episode_count !== undefined ? Number(row.episode_count) : null,
      totalBingeMin: row.total_binge_min !== null && row.total_binge_min !== undefined ? Number(row.total_binge_min) : null,
      imdbRating: row.imdb_rating !== null && row.imdb_rating !== undefined ? Number(row.imdb_rating) : null,
      imdbVotes: Number(row.imdb_votes ?? 0),
      tmdbScore: row.tmdb_score !== null && row.tmdb_score !== undefined ? Number(row.tmdb_score) : null,
      anilistScore: row.anilist_score !== null && row.anilist_score !== undefined ? Number(row.anilist_score) : null,
      anilistFavourites: Number(row.anilist_favourites ?? 0),
      malScore: row.mal_score !== null && row.mal_score !== undefined ? Number(row.mal_score) : null,
      rtScore: row.rt_score !== null && row.rt_score !== undefined ? Number(row.rt_score) : null,
      metacriticScore: row.metacritic_score !== null && row.metacritic_score !== undefined ? Number(row.metacritic_score) : null,
      weightedScore: row.weighted_score !== null && row.weighted_score !== undefined ? Number(row.weighted_score) : null,
      hiddenGemScore: row.hidden_gem_score !== null && row.hidden_gem_score !== undefined ? Number(row.hidden_gem_score) : null,
      pacingScore: row.pacing_score !== null && row.pacing_score !== undefined ? Number(row.pacing_score) : null,
      toneScore: row.tone_score !== null && row.tone_score !== undefined ? Number(row.tone_score) : null,
      originalLanguage: row.original_language ? String(row.original_language) : null,
      originCountries: parseJsonArray<string>(row.origin_countries_json),
      cert: certMap.get(uid) ?? null,
      genres: parseJsonArray<string>(row.genres_json),
      subgenres: parseJsonArray<string>(row.subgenres_json),
      leadCredits: leadMap.get(uid) ?? [],
      studios: studioMap.get(uid) ?? [],
      providers: provMap.get(uid) ?? [],
      awards: awardMap.get(uid) ?? [],
      isBw: Number(row.is_bw ?? 0) === 1,
      collectionId: row.collection_id !== null && row.collection_id !== undefined ? Number(row.collection_id) : null,
      collectionName: row.collection_name ? String(row.collection_name) : null,
      posterPath: row.poster_path ? String(row.poster_path) : null,
      backdropPath: row.backdrop_path ? String(row.backdrop_path) : null,
      anilistCoverUrl: row.anilist_cover_url ? String(row.anilist_cover_url) : null,
      me: meMap.get(uid) ?? {
        status: null,
        rating: null,
        isFavorite: false,
        progressEp: null,
        note: null,
        updatedAt: null,
      },
      householdAvg,
      unwatchedCount: Math.max(0, householdSize - watchedCount),
      householdSize,
    };
  });
}
