import type { InValue } from '@libsql/client';
import type { FilterAST, SortKey } from '@watchindex/shared';

export interface BuiltQuery {
  whereSql: string;
  orderBySql: string;
  args: InValue[];
  limit: number;
  offset: number;
}

const SORT_MAP: Record<SortKey, string> = {
  weighted: 'COALESCE(t.weighted_score, t.imdb_rating, 0) DESC, t.imdb_votes DESC, t.uid ASC',
  imdb: 'COALESCE(t.imdb_rating, 0) DESC, t.imdb_votes DESC, t.uid ASC',
  votes: 't.imdb_votes DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  gem: 'COALESCE(t.hidden_gem_score, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  rt: 'COALESCE(t.rt_score, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  anilist: 'COALESCE(t.anilist_score, 0) DESC, t.anilist_favourites DESC, t.uid ASC',
  year_desc: 'COALESCE(t.release_year, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  year_asc: 'COALESCE(t.release_year, 9999) ASC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  runtime_asc: 'COALESCE(t.runtime_min, 99999) ASC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  binge_asc: 'COALESCE(t.total_binge_min, t.runtime_min, 99999) ASC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  roi: 'COALESCE(t.roi_ratio, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  added: 't.updated_at DESC, t.uid DESC',
  title: 'LOWER(t.title) ASC, t.uid ASC',
};

function sanitizeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((tok) => tok.replace(/[^a-zA-Z0-9\u00C0-\u024F\u3040-\u30FF\u4E00-\u9FAF\u0900-\u097F_-]/g, ''))
    .filter(Boolean);
  if (!tokens.length) return '';
  return tokens.map((tok) => `"${tok}"*`).join(' AND ');
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/**
 * Compiles a validated FilterAST into strictly parameterized SQLite/Turso SQL.
 * Zero raw string interpolation of user inputs or DSL fragments.
 */
export function buildFilterQuery(ast: FilterAST, userId: string, householdSize = 3): BuiltQuery {
  const where: string[] = [];
  const args: InValue[] = [];

  // Default: IMDb isAdult=1 entries are indexed in DB but hidden unless requested
  if (!ast.includeAdult) {
    where.push('t.is_adult = 0');
  }

  // FTS5 full-text prefix search
  if (ast.q.trim()) {
    const fts = sanitizeFtsQuery(ast.q);
    if (fts) {
      where.push('t.uid IN (SELECT rowid FROM titles_fts WHERE titles_fts MATCH ?)');
      args.push(fts);
    } else {
      where.push('(LOWER(t.title) LIKE ? OR LOWER(COALESCE(t.original_title, \'\')) LIKE ?)');
      const like = `%${ast.q.trim().toLowerCase()}%`;
      args.push(like, like);
    }
  }

  // Primary Kinds
  if (ast.kinds.length) {
    where.push(`t.kind IN (${placeholders(ast.kinds.length)})`);
    args.push(...ast.kinds);
  }
  if (ast.excludeKinds.length) {
    where.push(`t.kind NOT IN (${placeholders(ast.excludeKinds.length)})`);
    args.push(...ast.excludeKinds);
  }

  // Categories (two-axis tags via json_each)
  if (ast.categories.length) {
    const checks = ast.categories.map(
      () => 'EXISTS (SELECT 1 FROM json_each(t.category_tags_json) je WHERE LOWER(je.value) = LOWER(?))',
    );
    where.push(ast.categoryMode === 'all' ? `(${checks.join(' AND ')})` : `(${checks.join(' OR ')})`);
    args.push(...ast.categories);
  }
  for (const cat of ast.excludeCategories) {
    where.push('NOT EXISTS (SELECT 1 FROM json_each(t.category_tags_json) je WHERE LOWER(je.value) = LOWER(?))');
    args.push(cat);
  }

  // Release status
  if (ast.statuses.length) {
    const statusChecks = ast.statuses.map(() => 'LOWER(t.status) = LOWER(?)');
    where.push(`(${statusChecks.join(' OR ')})`);
    args.push(...ast.statuses);
  }

  // Ratings & Quality
  if (ast.minImdb !== null) {
    where.push('t.imdb_rating >= ?');
    args.push(ast.minImdb);
  }
  if (ast.maxImdb !== null) {
    where.push('t.imdb_rating <= ?');
    args.push(ast.maxImdb);
  }
  if (ast.minVotes !== null) {
    where.push('t.imdb_votes >= ?');
    args.push(ast.minVotes);
  }
  if (ast.maxVotes !== null) {
    where.push('t.imdb_votes <= ?');
    args.push(ast.maxVotes);
  }
  if (ast.minTmdb !== null) {
    where.push('t.tmdb_score >= ?');
    args.push(ast.minTmdb);
  }
  if (ast.minAnilist !== null) {
    where.push('t.anilist_score >= ?');
    args.push(ast.minAnilist);
  }
  if (ast.minRt !== null) {
    where.push('t.rt_score >= ?');
    args.push(ast.minRt);
  }
  if (ast.minGem !== null) {
    where.push('t.hidden_gem_score >= ?');
    args.push(ast.minGem);
  }
  if (ast.hiddenGemsOnly) {
    where.push('t.imdb_rating >= 7.6 AND t.imdb_votes <= 120000');
  }
  if (ast.hasCriticsScore) {
    where.push('(t.rt_score IS NOT NULL OR t.metacritic_score IS NOT NULL)');
  }

  // Time & Length
  if (ast.minYear !== null) {
    where.push('t.release_year >= ?');
    args.push(ast.minYear);
  }
  if (ast.maxYear !== null) {
    where.push('t.release_year <= ?');
    args.push(ast.maxYear);
  }
  if (ast.minRuntime !== null) {
    where.push('t.runtime_min >= ?');
    args.push(ast.minRuntime);
  }
  if (ast.maxRuntime !== null) {
    where.push('t.runtime_min <= ?');
    args.push(ast.maxRuntime);
  }
  if (ast.maxBingeHours !== null) {
    where.push('COALESCE(t.total_binge_min, t.runtime_min, 0) <= ?');
    args.push(Math.round(ast.maxBingeHours * 60));
  }
  if (ast.animeSeason.length) {
    const sChecks = ast.animeSeason.map(() => 'LOWER(COALESCE(t.anime_season, \'\')) LIKE LOWER(?)');
    where.push(`(${sChecks.join(' OR ')})`);
    args.push(...ast.animeSeason.map((s) => `%${s}%`));
  }

  // Genres & Subgenres (with combined OR support when both genres + subgenres like Comedy OR Rom-Com are requested)
  const hasRomComCombo =
    ast.genreMode === 'any' &&
    ast.genres.length > 0 &&
    ast.subgenres.some((s) => s.toLowerCase() === 'rom-com');

  if (hasRomComCombo) {
    const gChecks = ast.genres.map(
      () => 'EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))',
    );
    const sChecks = ast.subgenres.map((s) => {
      if (s.toLowerCase() === 'rom-com') {
        return `(EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = 'rom-com')
          OR (EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = 'comedy')
              AND EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = 'romance')))`;
      }
      return 'EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = LOWER(?))';
    });
    where.push(`(${[...gChecks, ...sChecks].join(' OR ')})`);
    args.push(...ast.genres);
    for (const s of ast.subgenres) {
      if (s.toLowerCase() !== 'rom-com') args.push(s);
    }
  } else {
    if (ast.genres.length) {
      const checks = ast.genres.map(
        () => 'EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))',
      );
      where.push(ast.genreMode === 'all' ? `(${checks.join(' AND ')})` : `(${checks.join(' OR ')})`);
      args.push(...ast.genres);
    }
    if (ast.subgenres.length) {
      const checks = ast.subgenres.map((s) => {
        if (s.toLowerCase() === 'rom-com') {
          return `(EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = 'rom-com')
            OR (EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = 'comedy')
                AND EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = 'romance')))`;
        }
        return 'EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = LOWER(?))';
      });
      where.push(ast.subgenreMode === 'all' ? `(${checks.join(' AND ')})` : `(${checks.join(' OR ')})`);
      for (const s of ast.subgenres) {
        if (s.toLowerCase() !== 'rom-com') args.push(s);
      }
    }
  }

  for (const g of ast.excludeGenres) {
    where.push('NOT EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))');
    args.push(g);
  }
  for (const s of ast.excludeSubgenres) {
    where.push('NOT EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = LOWER(?))');
    args.push(s);
  }

  // Tags & AniList spoiler/rank discipline
  for (const tag of ast.tags) {
    const spoilerClause = ast.hideSpoilers ? 'AND tt.is_spoiler = 0' : '';
    const rankClause = ast.anilistMinRank > 0 ? 'AND (tg.tag_type != \'anilist_tag\' OR COALESCE(tt.rank, 100) >= ?)' : '';
    where.push(
      `EXISTS (SELECT 1 FROM title_tags tt JOIN tags tg ON tg.tag_id = tt.tag_id
        WHERE tt.uid = t.uid AND LOWER(tg.label) LIKE LOWER(?) ${spoilerClause} ${rankClause})`,
    );
    args.push(`%${tag}%`);
    if (ast.anilistMinRank > 0) args.push(ast.anilistMinRank);
  }
  for (const tag of ast.excludeTags) {
    where.push(
      `NOT EXISTS (SELECT 1 FROM title_tags tt JOIN tags tg ON tg.tag_id = tt.tag_id
        WHERE tt.uid = t.uid AND LOWER(tg.label) LIKE LOWER(?))`,
    );
    args.push(`%${tag}%`);
    // Also exclude matching genre/subgenre so "-tag:horror" excludes Horror genres naturally
    where.push('NOT EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))');
    args.push(tag);
  }

  if (ast.demographics.length) {
    where.push(`LOWER(COALESCE(t.demographic, '')) IN (${placeholders(ast.demographics.length)})`);
    args.push(...ast.demographics.map((d) => d.toLowerCase()));
  }
  if (ast.sourceMaterials.length) {
    where.push(`LOWER(COALESCE(t.source_material, '')) IN (${placeholders(ast.sourceMaterials.length)})`);
    args.push(...ast.sourceMaterials.map((s) => s.toLowerCase()));
  }
  if (ast.movements.length) {
    const mChecks = ast.movements.map(
      () => 'EXISTS (SELECT 1 FROM json_each(t.movements_json) je WHERE LOWER(je.value) = LOWER(?))',
    );
    where.push(`(${mChecks.join(' OR ')})`);
    args.push(...ast.movements);
  }

  // Pacing & Tone spectrum (0–100)
  if (ast.minPacing !== null) {
    where.push('t.pacing_score >= ?');
    args.push(ast.minPacing);
  }
  if (ast.maxPacing !== null) {
    where.push('t.pacing_score <= ?');
    args.push(ast.maxPacing);
  }
  if (ast.minTone !== null) {
    where.push('t.tone_score >= ?');
    args.push(ast.minTone);
  }
  if (ast.maxTone !== null) {
    where.push('t.tone_score <= ?');
    args.push(ast.maxTone);
  }

  // People & Collaborators (AND matching across all named collaborators)
  for (const person of ast.people) {
    if (ast.peopleRole !== 'any') {
      where.push(
        `EXISTS (SELECT 1 FROM title_credits tc JOIN people p ON p.person_id = tc.person_id
          WHERE tc.uid = t.uid AND LOWER(p.name) LIKE LOWER(?) AND LOWER(tc.role) = LOWER(?))`,
      );
      args.push(`%${person}%`, ast.peopleRole);
    } else {
      where.push(
        `EXISTS (SELECT 1 FROM title_credits tc JOIN people p ON p.person_id = tc.person_id
          WHERE tc.uid = t.uid AND LOWER(p.name) LIKE LOWER(?))`,
      );
      args.push(`%${person}%`);
    }
  }

  // Studios & Networks
  if (ast.studios.length) {
    const sChecks = ast.studios.map(
      () =>
        `EXISTS (SELECT 1 FROM title_companies tc JOIN companies c ON c.company_id = tc.company_id
          WHERE tc.uid = t.uid AND LOWER(c.name) LIKE LOWER(?) AND c.company_type = 'studio')`,
    );
    where.push(`(${sChecks.join(' OR ')})`);
    args.push(...ast.studios.map((s) => `%${s}%`));
  }
  if (ast.networks.length) {
    const nChecks = ast.networks.map(
      () =>
        `EXISTS (SELECT 1 FROM title_companies tc JOIN companies c ON c.company_id = tc.company_id
          WHERE tc.uid = t.uid AND LOWER(c.name) LIKE LOWER(?) AND c.company_type = 'network')`,
    );
    where.push(`(${nChecks.join(' OR ')})`);
    args.push(...ast.networks.map((n) => `%${n}%`));
  }

  // Language, Origin, Certification
  if (ast.languages.length) {
    where.push(`LOWER(COALESCE(t.original_language, '')) IN (${placeholders(ast.languages.length)})`);
    args.push(...ast.languages.map((l) => l.toLowerCase()));
  }
  if (ast.excludeLanguages.length) {
    where.push(`LOWER(COALESCE(t.original_language, '')) NOT IN (${placeholders(ast.excludeLanguages.length)})`);
    args.push(...ast.excludeLanguages.map((l) => l.toLowerCase()));
  }
  if (ast.countries.length) {
    const cChecks = ast.countries.map(
      () => 'EXISTS (SELECT 1 FROM json_each(t.origin_countries_json) je WHERE UPPER(je.value) = UPPER(?))',
    );
    where.push(`(${cChecks.join(' OR ')})`);
    args.push(...ast.countries);
  }
  if (ast.certifications.length) {
    where.push(
      `EXISTS (SELECT 1 FROM title_certs tc WHERE tc.uid = t.uid AND tc.country = ? AND UPPER(tc.cert) IN (${placeholders(ast.certifications.length)}))`,
    );
    args.push(ast.country, ...ast.certifications.map((c) => c.toUpperCase()));
  }

  // Awards, Format flags
  if (ast.awards.length) {
    const winnerSql = ast.winnerOnly ? "AND ta.result = 'winner'" : '';
    const aChecks = ast.awards.map(() => 'LOWER(ta.body) LIKE LOWER(?)');
    where.push(
      `EXISTS (SELECT 1 FROM title_awards ta WHERE ta.uid = t.uid ${winnerSql} AND (${aChecks.join(' OR ')}))`,
    );
    args.push(...ast.awards.map((a) => `%${a}%`));
  } else if (ast.winnerOnly) {
    where.push("EXISTS (SELECT 1 FROM title_awards ta WHERE ta.uid = t.uid AND ta.result = 'winner')");
  }
  if (ast.bwOnly) {
    where.push('t.is_bw = 1');
  }
  if (ast.standaloneOnly) {
    where.push('t.collection_id IS NULL');
  }

  // Availability / Providers (defaults to ast.country = 'IN')
  if (ast.providers.length) {
    const modeSql = ast.providerMode !== 'any' ? 'AND LOWER(tp.mode) = LOWER(?)' : '';
    where.push(
      `EXISTS (SELECT 1 FROM title_providers tp WHERE tp.uid = t.uid AND tp.country = ? ${modeSql} AND LOWER(tp.provider_name) IN (${placeholders(ast.providers.length)}))`,
    );
    args.push(ast.country);
    if (ast.providerMode !== 'any') args.push(ast.providerMode);
    args.push(...ast.providers.map((p) => p.toLowerCase()));
  } else if (ast.providerMode !== 'any') {
    where.push(
      'EXISTS (SELECT 1 FROM title_providers tp WHERE tp.uid = t.uid AND tp.country = ? AND LOWER(tp.mode) = LOWER(?))',
    );
    args.push(ast.country, ast.providerMode);
  }

  // Household & personal watch status
  if (ast.unwatchedByAll) {
    where.push(
      `NOT EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.status = 'watched')`,
    );
  } else if (ast.watchStatus === 'unwatched') {
    where.push(
      `NOT EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.user_id = ? AND uts.status = 'watched')`,
    );
    args.push(userId);
  } else if (ast.watchStatus === 'favorite') {
    where.push(
      `EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.user_id = ? AND uts.is_favorite = 1)`,
    );
    args.push(userId);
  } else if (['watched', 'watching', 'plan', 'dropped'].includes(ast.watchStatus)) {
    where.push(
      `EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.user_id = ? AND uts.status = ?)`,
    );
    args.push(userId, ast.watchStatus);
  }

  if (ast.ratedMinByGroup !== null) {
    where.push(
      `(SELECT AVG(uts.rating) FROM user_title_state uts WHERE uts.uid = t.uid AND uts.rating IS NOT NULL) >= ?`,
    );
    args.push(ast.ratedMinByGroup);
  }

  void householdSize;

  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    orderBySql: SORT_MAP[ast.sort] ?? SORT_MAP.weighted,
    args,
    limit: ast.perPage,
    offset: (ast.page - 1) * ast.perPage,
  };
}
