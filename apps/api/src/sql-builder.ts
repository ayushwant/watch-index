import type { InValue } from '@libsql/client';
import type { FilterAST, LogicMode, SortKey } from '@watchindex/shared';

export interface BuiltQuery {
  whereSql: string;
  orderBySql: string;
  args: InValue[];
  orderArgs: InValue[];
  exactWhereSql: string;
  exactArgs: InValue[];
  hasOrLogic: boolean;
  limit: number;
  offset: number;
}

const SORT_MAP: Record<SortKey, string> = {
  weighted: 'COALESCE(t.weighted_score, t.imdb_rating, 0) DESC, t.imdb_votes DESC, t.uid ASC',
  imdb: 'COALESCE(t.imdb_rating, 0) DESC, t.imdb_votes DESC, t.uid ASC',
  votes: 't.imdb_votes DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  gem: 'COALESCE(t.hidden_gem_score, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  rt: 'COALESCE(t.rt_score, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  metacritic: 'COALESCE(t.metacritic_score, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  anilist: 'COALESCE(t.anilist_score, 0) DESC, t.anilist_favourites DESC, t.uid ASC',
  mal: 'COALESCE(t.mal_score, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  year_desc: 'COALESCE(t.release_year, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  year_asc: 'COALESCE(t.release_year, 9999) ASC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  runtime_asc: 'COALESCE(t.runtime_min, 99999) ASC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  binge_asc: 'COALESCE(t.total_binge_min, t.runtime_min, 99999) ASC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  roi: 'COALESCE(t.roi_ratio, 0) DESC, COALESCE(t.imdb_rating, 0) DESC, t.uid ASC',
  added: 't.updated_at DESC, t.uid DESC',
  title: 'LOWER(t.title) ASC, t.uid ASC',
};

interface AtomicCond {
  sql: string;
  args: InValue[];
}

interface FilterSection {
  id: string;
  sql: string;
  args: InValue[];
  exactSql: string;
  exactArgs: InValue[];
}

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

function combineAtomGroup(
  atoms: AtomicCond[],
  mode: LogicMode,
  orRankAtoms: AtomicCond[],
): { sql: string; args: InValue[]; exactSql: string; exactArgs: InValue[]; usedOr: boolean } {
  const sqlOp = mode === 'all' ? ' AND ' : ' OR ';
  const sql = `(${atoms.map((a) => a.sql).join(sqlOp)})`;
  const args = atoms.flatMap((a) => a.args);
  const exactSql = `(${atoms.map((a) => a.sql).join(' AND ')})`;
  const exactArgs = atoms.flatMap((a) => a.args);
  const usedOr = mode === 'any' && atoms.length > 1;
  if (usedOr) {
    orRankAtoms.push(...atoms);
  }
  return { sql, args, exactSql, exactArgs, usedOr };
}

/**
 * Compiles a validated FilterAST into strictly parameterized SQLite/Turso SQL.
 * - Default logic is AND both within multi-value filters and across filter sections.
 * - When OR is chosen (within a filter or across sections), results are ranked by
 *   Venn overlap count DESC first (all AND intersection items before OR-only items),
 *   then by the selected sort key.
 */
export function buildFilterQuery(ast: FilterAST, userId: string): BuiltQuery {
  const guards: AtomicCond[] = [];
  const orRankAtoms: AtomicCond[] = [];
  let hasOrLogic = false;

  // Always-required safety guard: isAdult=1 entries stay hidden unless toggled ON
  if (!ast.includeAdult) {
    guards.push({ sql: 't.is_adult = 0', args: [] });
  }

  // Always-required full-text search query
  if (ast.q.trim()) {
    const fts = sanitizeFtsQuery(ast.q);
    if (fts) {
      guards.push({ sql: 't.uid IN (SELECT rowid FROM titles_fts WHERE titles_fts MATCH ?)', args: [fts] });
    } else {
      const like = `%${ast.q.trim().toLowerCase()}%`;
      guards.push({
        sql: "(LOWER(t.title) LIKE ? OR LOWER(COALESCE(t.original_title, '')) LIKE ?)",
        args: [like, like],
      });
    }
  }

  const sections: FilterSection[] = [];
  const pushSection = (id: string, parts: AtomicCond[], exactParts: AtomicCond[] = parts) => {
    if (!parts.length) return;
    sections.push({
      id,
      sql: parts.length === 1 ? parts[0].sql : `(${parts.map((p) => p.sql).join(' AND ')})`,
      args: parts.flatMap((p) => p.args),
      exactSql: exactParts.length === 1 ? exactParts[0].sql : `(${exactParts.map((p) => p.sql).join(' AND ')})`,
      exactArgs: exactParts.flatMap((p) => p.args),
    });
  };

  // 1. Format & Axis
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.kinds.length) {
      const cond = { sql: `t.kind IN (${placeholders(ast.kinds.length)})`, args: [...ast.kinds] };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.excludeKinds.length) {
      const cond = { sql: `t.kind NOT IN (${placeholders(ast.excludeKinds.length)})`, args: [...ast.excludeKinds] };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.categories.length) {
      const atoms = ast.categories.map((cat) => ({
        sql: 'EXISTS (SELECT 1 FROM json_each(t.category_tags_json) je WHERE LOWER(je.value) = LOWER(?))',
        args: [cat],
      }));
      const grp = combineAtomGroup(atoms, ast.categoryMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    for (const cat of ast.excludeCategories) {
      const cond = {
        sql: 'NOT EXISTS (SELECT 1 FROM json_each(t.category_tags_json) je WHERE LOWER(je.value) = LOWER(?))',
        args: [cat],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.statuses.length) {
      const cond = {
        sql: `(${ast.statuses.map(() => 'LOWER(t.status) = LOWER(?)').join(' OR ')})`,
        args: [...ast.statuses],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    pushSection('format', parts, exactParts);
  }

  // 2. Genres
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.genres.length) {
      const atoms = ast.genres.map((g) => ({
        sql: 'EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))',
        args: [g],
      }));
      const grp = combineAtomGroup(atoms, ast.genreMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    for (const g of ast.excludeGenres) {
      const cond = {
        sql: 'NOT EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))',
        args: [g],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    pushSection('genres', parts, exactParts);
  }

  // 3. Subgenres & vibes
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.subgenres.length) {
      const atoms: AtomicCond[] = ast.subgenres.map((s) => {
        if (s.toLowerCase() === 'rom-com') {
          return {
            sql: `(EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = 'rom-com')
              OR (EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = 'comedy')
                  AND EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = 'romance')))`,
            args: [],
          };
        }
        return {
          sql: 'EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = LOWER(?))',
          args: [s],
        };
      });
      const grp = combineAtomGroup(atoms, ast.subgenreMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    for (const s of ast.excludeSubgenres) {
      const cond = {
        sql: 'NOT EXISTS (SELECT 1 FROM json_each(t.subgenres_json) je WHERE LOWER(je.value) = LOWER(?))',
        args: [s],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    pushSection('subgenres', parts, exactParts);
  }

  // 4. Scores & Quality (IMDb, TMDB, Rotten Tomatoes, Metacritic, AniList, MAL, Hidden Gem)
  {
    const parts: AtomicCond[] = [];
    if (ast.minImdb !== null) parts.push({ sql: 't.imdb_rating >= ?', args: [ast.minImdb] });
    if (ast.maxImdb !== null) parts.push({ sql: 't.imdb_rating <= ?', args: [ast.maxImdb] });
    if (ast.minVotes !== null) parts.push({ sql: 't.imdb_votes >= ?', args: [ast.minVotes] });
    if (ast.maxVotes !== null) parts.push({ sql: 't.imdb_votes <= ?', args: [ast.maxVotes] });
    if (ast.minTmdb !== null) parts.push({ sql: 't.tmdb_score >= ?', args: [ast.minTmdb] });
    if (ast.maxTmdb !== null) parts.push({ sql: 't.tmdb_score <= ?', args: [ast.maxTmdb] });
    if (ast.minRt !== null) parts.push({ sql: 't.rt_score >= ?', args: [ast.minRt] });
    if (ast.maxRt !== null) parts.push({ sql: 't.rt_score <= ?', args: [ast.maxRt] });
    if (ast.minMetacritic !== null) parts.push({ sql: 't.metacritic_score >= ?', args: [ast.minMetacritic] });
    if (ast.maxMetacritic !== null) parts.push({ sql: 't.metacritic_score <= ?', args: [ast.maxMetacritic] });
    if (ast.minAnilist !== null) parts.push({ sql: 't.anilist_score >= ?', args: [ast.minAnilist] });
    if (ast.maxAnilist !== null) parts.push({ sql: 't.anilist_score <= ?', args: [ast.maxAnilist] });
    if (ast.minMal !== null) parts.push({ sql: 't.mal_score >= ?', args: [ast.minMal] });
    if (ast.maxMal !== null) parts.push({ sql: 't.mal_score <= ?', args: [ast.maxMal] });
    if (ast.minGem !== null) parts.push({ sql: 't.hidden_gem_score >= ?', args: [ast.minGem] });
    if (ast.hiddenGemsOnly) parts.push({ sql: 't.imdb_rating >= 7.6 AND t.imdb_votes <= 120000', args: [] });
    if (ast.hasCriticsScore) parts.push({ sql: '(t.rt_score IS NOT NULL OR t.metacritic_score IS NOT NULL)', args: [] });
    pushSection('scores', parts);
  }

  // 5. Availability & Certifications
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.providers.length) {
      const modeSql = ast.providerMode !== 'any' ? 'AND LOWER(tp.mode) = LOWER(?)' : '';
      const atoms: AtomicCond[] = ast.providers.map((p) => {
        const a: InValue[] = [ast.country];
        if (ast.providerMode !== 'any') a.push(ast.providerMode);
        a.push(p.toLowerCase());
        return {
          sql: `EXISTS (SELECT 1 FROM title_providers tp WHERE tp.uid = t.uid AND tp.country = ? ${modeSql} AND LOWER(tp.provider_name) = ?)`,
          args: a,
        };
      });
      const grp = combineAtomGroup(atoms, ast.providerMatchMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    } else if (ast.providerMode !== 'any') {
      const cond = {
        sql: 'EXISTS (SELECT 1 FROM title_providers tp WHERE tp.uid = t.uid AND tp.country = ? AND LOWER(tp.mode) = LOWER(?))',
        args: [ast.country, ast.providerMode],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.certifications.length) {
      const cond = {
        sql: `EXISTS (SELECT 1 FROM title_certs tc WHERE tc.uid = t.uid AND tc.country = ? AND UPPER(tc.cert) IN (${placeholders(ast.certifications.length)}))`,
        args: [ast.country, ...ast.certifications.map((c) => c.toUpperCase())],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    pushSection('availability', parts, exactParts);
  }

  // 6. Era & Runtime
  {
    const parts: AtomicCond[] = [];
    if (ast.minYear !== null) parts.push({ sql: 't.release_year >= ?', args: [ast.minYear] });
    if (ast.maxYear !== null) parts.push({ sql: 't.release_year <= ?', args: [ast.maxYear] });
    if (ast.minRuntime !== null) parts.push({ sql: 't.runtime_min >= ?', args: [ast.minRuntime] });
    if (ast.maxRuntime !== null) parts.push({ sql: 't.runtime_min <= ?', args: [ast.maxRuntime] });
    if (ast.maxBingeHours !== null) {
      parts.push({ sql: 'COALESCE(t.total_binge_min, t.runtime_min, 0) <= ?', args: [Math.round(ast.maxBingeHours * 60)] });
    }
    if (ast.animeSeason.length) {
      parts.push({
        sql: `(${ast.animeSeason.map(() => "LOWER(COALESCE(t.anime_season, '')) LIKE LOWER(?)").join(' OR ')})`,
        args: ast.animeSeason.map((s) => `%${s}%`),
      });
    }
    pushSection('era', parts);
  }

  // 7. Language & Origin
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.languages.length) {
      const cond = {
        sql: `LOWER(COALESCE(t.original_language, '')) IN (${placeholders(ast.languages.length)})`,
        args: ast.languages.map((l) => l.toLowerCase()),
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.excludeLanguages.length) {
      const cond = {
        sql: `LOWER(COALESCE(t.original_language, '')) NOT IN (${placeholders(ast.excludeLanguages.length)})`,
        args: ast.excludeLanguages.map((l) => l.toLowerCase()),
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.countries.length) {
      const atoms = ast.countries.map((cc) => ({
        sql: 'EXISTS (SELECT 1 FROM json_each(t.origin_countries_json) je WHERE UPPER(je.value) = UPPER(?))',
        args: [cc],
      }));
      const grp = combineAtomGroup(atoms, ast.countryMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    pushSection('language', parts, exactParts);
  }

  // 8. Pacing & Tone spectrum
  {
    const parts: AtomicCond[] = [];
    if (ast.minPacing !== null) parts.push({ sql: 't.pacing_score >= ?', args: [ast.minPacing] });
    if (ast.maxPacing !== null) parts.push({ sql: 't.pacing_score <= ?', args: [ast.maxPacing] });
    if (ast.minTone !== null) parts.push({ sql: 't.tone_score >= ?', args: [ast.minTone] });
    if (ast.maxTone !== null) parts.push({ sql: 't.tone_score <= ?', args: [ast.maxTone] });
    pushSection('pacing', parts);
  }

  // 9. People & Collaborators
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.people.length) {
      const atoms: AtomicCond[] = ast.people.map((person) =>
        ast.peopleRole !== 'any'
          ? {
              sql: `EXISTS (SELECT 1 FROM title_credits tc JOIN people p ON p.person_id = tc.person_id
                WHERE tc.uid = t.uid AND LOWER(p.name) LIKE LOWER(?) AND LOWER(tc.role) = LOWER(?))`,
              args: [`%${person}%`, ast.peopleRole],
            }
          : {
              sql: `EXISTS (SELECT 1 FROM title_credits tc JOIN people p ON p.person_id = tc.person_id
                WHERE tc.uid = t.uid AND LOWER(p.name) LIKE LOWER(?))`,
              args: [`%${person}%`],
            },
      );
      const grp = combineAtomGroup(atoms, ast.peopleMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    pushSection('people', parts, exactParts);
  }

  // 10. Studios, Networks, Tags & Anime metadata
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.studios.length) {
      const atoms = ast.studios.map((s) => ({
        sql: `EXISTS (SELECT 1 FROM title_companies tc JOIN companies c ON c.company_id = tc.company_id
          WHERE tc.uid = t.uid AND LOWER(c.name) LIKE LOWER(?) AND c.company_type = 'studio')`,
        args: [`%${s}%`],
      }));
      const grp = combineAtomGroup(atoms, ast.studioMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    if (ast.networks.length) {
      const atoms = ast.networks.map((n) => ({
        sql: `EXISTS (SELECT 1 FROM title_companies tc JOIN companies c ON c.company_id = tc.company_id
          WHERE tc.uid = t.uid AND LOWER(c.name) LIKE LOWER(?) AND c.company_type = 'network')`,
        args: [`%${n}%`],
      }));
      const grp = combineAtomGroup(atoms, ast.networkMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    if (ast.tags.length) {
      const spoilerClause = ast.hideSpoilers ? 'AND tt.is_spoiler = 0' : '';
      const rankClause =
        ast.anilistMinRank > 0 ? "AND (tg.tag_type != 'anilist_tag' OR COALESCE(tt.rank, 100) >= ?)" : '';
      const atoms: AtomicCond[] = ast.tags.map((tag) => ({
        sql: `EXISTS (SELECT 1 FROM title_tags tt JOIN tags tg ON tg.tag_id = tt.tag_id
          WHERE tt.uid = t.uid AND LOWER(tg.label) LIKE LOWER(?) ${spoilerClause} ${rankClause})`,
        args: ast.anilistMinRank > 0 ? [`%${tag}%`, ast.anilistMinRank] : [`%${tag}%`],
      }));
      const grp = combineAtomGroup(atoms, ast.tagMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    }
    for (const tag of ast.excludeTags) {
      parts.push({
        sql: `NOT EXISTS (SELECT 1 FROM title_tags tt JOIN tags tg ON tg.tag_id = tt.tag_id
          WHERE tt.uid = t.uid AND LOWER(tg.label) LIKE LOWER(?))`,
        args: [`%${tag}%`],
      });
      parts.push({
        sql: 'NOT EXISTS (SELECT 1 FROM json_each(t.genres_json) je WHERE LOWER(je.value) = LOWER(?))',
        args: [tag],
      });
      exactParts.push(parts[parts.length - 2], parts[parts.length - 1]);
    }
    if (ast.demographics.length) {
      const cond = {
        sql: `LOWER(COALESCE(t.demographic, '')) IN (${placeholders(ast.demographics.length)})`,
        args: ast.demographics.map((d) => d.toLowerCase()),
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.sourceMaterials.length) {
      const cond = {
        sql: `LOWER(COALESCE(t.source_material, '')) IN (${placeholders(ast.sourceMaterials.length)})`,
        args: ast.sourceMaterials.map((s) => s.toLowerCase()),
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.movements.length) {
      const cond = {
        sql: `(${ast.movements.map(() => 'EXISTS (SELECT 1 FROM json_each(t.movements_json) je WHERE LOWER(je.value) = LOWER(?))').join(' OR ')})`,
        args: [...ast.movements],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    pushSection('tags', parts, exactParts);
  }

  // 11. Awards & Print Flags
  {
    const parts: AtomicCond[] = [];
    const exactParts: AtomicCond[] = [];
    if (ast.awards.length) {
      const winnerSql = ast.winnerOnly ? "AND ta.result = 'winner'" : '';
      const atoms = ast.awards.map((a) => ({
        sql: `EXISTS (SELECT 1 FROM title_awards ta WHERE ta.uid = t.uid ${winnerSql} AND LOWER(ta.body) LIKE LOWER(?))`,
        args: [`%${a}%`],
      }));
      const grp = combineAtomGroup(atoms, ast.awardMode, orRankAtoms);
      if (grp.usedOr) hasOrLogic = true;
      parts.push({ sql: grp.sql, args: grp.args });
      exactParts.push({ sql: grp.exactSql, args: grp.exactArgs });
    } else if (ast.winnerOnly) {
      const cond = {
        sql: "EXISTS (SELECT 1 FROM title_awards ta WHERE ta.uid = t.uid AND ta.result = 'winner')",
        args: [],
      };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.bwOnly) {
      const cond = { sql: 't.is_bw = 1', args: [] };
      parts.push(cond);
      exactParts.push(cond);
    }
    if (ast.standaloneOnly) {
      const cond = { sql: 't.collection_id IS NULL', args: [] };
      parts.push(cond);
      exactParts.push(cond);
    }
    pushSection('awards', parts, exactParts);
  }

  // 12. Personal Watch Status
  {
    const parts: AtomicCond[] = [];
    if (ast.watchStatus === 'unwatched') {
      parts.push({
        sql: "NOT EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.user_id = ? AND uts.status = 'watched')",
        args: [userId],
      });
    } else if (ast.watchStatus === 'favorite') {
      parts.push({
        sql: 'EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.user_id = ? AND uts.is_favorite = 1)',
        args: [userId],
      });
    } else if (['watched', 'watching', 'plan', 'dropped'].includes(ast.watchStatus)) {
      parts.push({
        sql: 'EXISTS (SELECT 1 FROM user_title_state uts WHERE uts.uid = t.uid AND uts.user_id = ? AND uts.status = ?)',
        args: [userId, ast.watchStatus],
      });
    }
    pushSection('watch', parts);
  }

  // Cross-filter section grouping (global crossFilterMode OR per-boundary sectionJoins)
  const groupedClauses: AtomicCond[] = [];
  if (sections.length > 0) {
    if (ast.crossFilterMode === 'any' && sections.length > 1) {
      hasOrLogic = true;
      groupedClauses.push({
        sql: `(${sections.map((s) => s.sql).join(' OR ')})`,
        args: sections.flatMap((s) => s.args),
      });
      for (const s of sections) {
        orRankAtoms.push({ sql: s.sql, args: s.args });
      }
    } else {
      let currentGroup: FilterSection[] = [sections[0]];
      const flushGroup = () => {
        if (currentGroup.length === 1) {
          groupedClauses.push({ sql: currentGroup[0].sql, args: currentGroup[0].args });
        } else {
          hasOrLogic = true;
          groupedClauses.push({
            sql: `(${currentGroup.map((s) => s.sql).join(' OR ')})`,
            args: currentGroup.flatMap((s) => s.args),
          });
          for (const s of currentGroup) {
            orRankAtoms.push({ sql: s.sql, args: s.args });
          }
        }
        currentGroup = [];
      };

      for (let i = 1; i < sections.length; i++) {
        const joinMode: LogicMode = ast.sectionJoins?.[sections[i].id] ?? 'all';
        if (joinMode === 'any') {
          currentGroup.push(sections[i]);
        } else {
          flushGroup();
          currentGroup = [sections[i]];
        }
      }
      flushGroup();
    }
  }

  const allWhereParts = [...guards, ...groupedClauses];
  const whereSql = allWhereParts.length ? `WHERE ${allWhereParts.map((p) => p.sql).join(' AND ')}` : '';
  const args = allWhereParts.flatMap((p) => p.args);

  // Exact Venn intersection WHERE clause (all sections & multi-value filters ANDed)
  const allExactParts = [
    ...guards,
    ...sections.map((s) => ({ sql: s.exactSql, args: s.exactArgs })),
  ];
  const exactWhereSql = allExactParts.length ? `WHERE ${allExactParts.map((p) => p.sql).join(' AND ')}` : '';
  const exactArgs = allExactParts.flatMap((p) => p.args);

  // Venn overlap ORDER BY: all AND intersection matches first, then partial OR matches
  const baseSort = SORT_MAP[ast.sort] ?? SORT_MAP.weighted;
  let orderBySql = baseSort;
  let orderArgs: InValue[] = [];
  if (hasOrLogic && orRankAtoms.length > 0) {
    const scoreExpr = orRankAtoms.map((a) => `(CASE WHEN ${a.sql} THEN 1 ELSE 0 END)`).join(' + ');
    orderBySql = `(${scoreExpr}) DESC, ${baseSort}`;
    orderArgs = orRankAtoms.flatMap((a) => a.args);
  }

  return {
    whereSql,
    orderBySql,
    args,
    orderArgs,
    exactWhereSql,
    exactArgs,
    hasOrLogic,
    limit: ast.perPage,
    offset: (ast.page - 1) * ast.perPage,
  };
}
