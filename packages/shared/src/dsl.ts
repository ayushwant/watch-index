import { FilterASTSchema, type FilterAST, type MediaKind, normalizeMediaKind } from './schema.js';

const PRIMARY_KINDS = new Set<string>([
  'movie',
  'film',
  'series',
  'tv',
  'tvseries',
  'miniseries',
  'tvminiseries',
  'mini',
  'short',
  'tv_movie',
  'tvmovie',
  'tv_special',
  'tvspecial',
  'special',
  'ova',
  'ona',
  'music_video',
]);

const CATEGORY_ALIASES: Record<string, string> = {
  anime: 'anime',
  doc: 'documentary',
  docs: 'documentary',
  documentary: 'documentary',
  docuseries: 'docuseries',
  animation: 'western_animation',
  western_animation: 'western_animation',
  stop_motion: 'stop_motion',
  cgi: 'cgi_3d',
  standup: 'standup_comedy',
  concert: 'concert_film',
  kdrama: 'kdrama',
  cdrama: 'cdrama',
  jdrama: 'jdrama',
  indian: 'bollywood_indian',
  bollywood: 'bollywood_indian',
  arthouse: 'arthouse',
  anthology: 'anthology',
  bw: 'black_and_white',
};

const GENRE_ALIASES: Record<string, string> = {
  'rom-com': 'rom-com',
  romcom: 'rom-com',
  'romantic-comedy': 'rom-com',
  'sci-fi': 'Sci-Fi',
  scifi: 'Sci-Fi',
  comedy: 'Comedy',
  romance: 'Romance',
  drama: 'Drama',
  thriller: 'Thriller',
  mystery: 'Mystery',
  crime: 'Crime',
  action: 'Action',
  adventure: 'Adventure',
  fantasy: 'Fantasy',
  horror: 'Horror',
  history: 'History',
  war: 'War',
  documentary: 'Documentary',
  music: 'Music',
  nature: 'Nature',
  animation: 'Animation',
  family: 'Family',
  sport: 'Sport',
  'slice-of-life': 'Slice of Life',
};

function parseCompactNumber(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)([km])?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const mult = m[2] === 'm' ? 1_000_000 : m[2] === 'k' ? 1_000 : 1;
  return Math.round(n * mult);
}

function splitList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
}

function normalizeGenre(raw: string): string {
  const key = raw.trim().toLowerCase();
  return GENRE_ALIASES[key] ?? raw.trim();
}

function tokenizeDsl(input: string): string[] {
  const tokens: string[] = [];
  const regex = /-?[a-z_]+(?::|>=|<=|>|<)(?:"[^"]*"|[^\s]+)|"[^"]*"|\S+/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

/**
 * Parses a WatchIndex Power Query DSL string into a validated FilterAST patch.
 * Works seamlessly with 2-way synced UI chips and URL state.
 */
export function parseDsl(raw: string, base: Partial<FilterAST> = {}): FilterAST {
  const state: FilterAST = FilterASTSchema.parse({ ...base });
  const textParts: string[] = [];

  for (const tok of tokenizeDsl(raw.trim())) {
    const m = tok.match(/^(-?)([a-z_]+)(:|>=|<=|>|<)(.+)$/i);
    if (!m) {
      textParts.push(tok.replace(/^"|"$/g, ''));
      continue;
    }

    const neg = m[1] === '-';
    const field = m[2].toLowerCase();
    const op = m[3];
    const valRaw = m[4].replace(/^"|"$/g, '').trim();
    const valLow = valRaw.toLowerCase();

    if (field === 'kind' && op === ':') {
      for (const item of splitList(valLow)) {
        if (PRIMARY_KINDS.has(item)) {
          const nk = normalizeMediaKind(item);
          if (neg) state.excludeKinds.push(nk);
          else state.kinds.push(nk);
        } else {
          const cat = CATEGORY_ALIASES[item] ?? item;
          if (neg) state.excludeCategories.push(cat);
          else state.categories.push(cat);
        }
      }
      continue;
    }

    if ((field === 'cat' || field === 'category') && op === ':') {
      for (const item of splitList(valLow)) {
        const cat = CATEGORY_ALIASES[item] ?? item;
        if (neg) state.excludeCategories.push(cat);
        else state.categories.push(cat);
      }
      continue;
    }

    if (field === 'genre' && op === ':') {
      const hasPlus = valRaw.includes('+');
      const items = (hasPlus ? valRaw.split('+') : splitList(valRaw)).map(normalizeGenre).filter(Boolean);
      if (!neg && items.length > 1) state.genreMode = hasPlus ? 'all' : 'any';
      for (const g of items) {
        if (g.toLowerCase() === 'rom-com') {
          if (neg) state.excludeSubgenres.push('Rom-Com');
          else state.subgenres.push('Rom-Com');
        } else if (neg) state.excludeGenres.push(g);
        else state.genres.push(g);
      }
      continue;
    }

    if ((field === 'sub' || field === 'subgenre') && op === ':') {
      for (const s of splitList(valRaw)) {
        const label = s.toLowerCase() === 'rom-com' ? 'Rom-Com' : s;
        if (neg) state.excludeSubgenres.push(label);
        else state.subgenres.push(label);
      }
      continue;
    }

    if (field === 'tag' && op === ':') {
      for (const t of splitList(valRaw)) {
        if (neg) state.excludeTags.push(t);
        else state.tags.push(t);
      }
      continue;
    }

    if (field === 'imdb') {
      const rng = valRaw.match(/^(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)$/);
      if (rng) {
        state.minImdb = parseFloat(rng[1]);
        state.maxImdb = parseFloat(rng[2]);
      } else {
        const n = parseFloat(valRaw);
        if (!Number.isNaN(n)) {
          if (op === '>=' || op === '>' || op === ':') state.minImdb = n;
          else if (op === '<=' || op === '<') state.maxImdb = n;
        }
      }
      continue;
    }

    if (field === 'tmdb' || field === 'rt' || field === 'mc' || field === 'metacritic' || field === 'anilist' || field === 'mal') {
      const rng = valRaw.match(/^(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)$/);
      const applyBounds = (lo: number | null, hi: number | null) => {
        if (field === 'tmdb') {
          if (lo !== null) state.minTmdb = lo;
          if (hi !== null) state.maxTmdb = hi;
        } else if (field === 'rt') {
          if (lo !== null) state.minRt = lo;
          if (hi !== null) state.maxRt = hi;
        } else if (field === 'mc' || field === 'metacritic') {
          if (lo !== null) state.minMetacritic = lo;
          if (hi !== null) state.maxMetacritic = hi;
        } else if (field === 'anilist') {
          if (lo !== null) state.minAnilist = lo;
          if (hi !== null) state.maxAnilist = hi;
        } else if (field === 'mal') {
          if (lo !== null) state.minMal = lo;
          if (hi !== null) state.maxMal = hi;
        }
      };
      if (rng) {
        applyBounds(parseFloat(rng[1]), parseFloat(rng[2]));
      } else {
        const n = parseFloat(valRaw);
        if (!Number.isNaN(n)) {
          if (op === '<=' || op === '<') applyBounds(null, n);
          else applyBounds(n, null);
        }
      }
      continue;
    }

    if (field === 'votes') {
      const rng = valRaw.match(/^([\d.km]+)\.\.([\d.km]+)$/i);
      if (rng) {
        state.minVotes = parseCompactNumber(rng[1]);
        state.maxVotes = parseCompactNumber(rng[2]);
      } else {
        const n = parseCompactNumber(valRaw);
        if (n !== null) {
          if (op === '<=' || op === '<') state.maxVotes = n;
          else state.minVotes = n;
        }
      }
      continue;
    }

    if (field === 'year') {
      const rng = valRaw.match(/^(\d{4})\.\.(\d{4})$/);
      if (rng) {
        state.minYear = Number(rng[1]);
        state.maxYear = Number(rng[2]);
      } else if (/^\d{4}$/.test(valRaw)) {
        const y = Number(valRaw);
        if (op === '>=' || op === '>') state.minYear = y;
        else if (op === '<=' || op === '<') state.maxYear = y;
        else {
          state.minYear = y;
          state.maxYear = y;
        }
      }
      continue;
    }

    if (field === 'decade' && op === ':') {
      const dm = valRaw.match(/^(\d{4})s?$/i);
      if (dm) {
        const start = Math.floor(Number(dm[1]) / 10) * 10;
        state.minYear = start;
        state.maxYear = start + 9;
      }
      continue;
    }

    if (field === 'max' && op === ':') {
      const n = parseInt(valRaw, 10);
      if (!Number.isNaN(n)) state.maxRuntime = n;
      continue;
    }
    if (field === 'min' && op === ':') {
      const n = parseInt(valRaw, 10);
      if (!Number.isNaN(n)) state.minRuntime = n;
      continue;
    }
    if (field === 'runtime') {
      const n = parseInt(valRaw, 10);
      if (!Number.isNaN(n)) {
        if (op === '<=' || op === '<' || op === ':') state.maxRuntime = n;
        else state.minRuntime = n;
      }
      continue;
    }
    if (field === 'binge' || field === 'total_hours') {
      const n = parseFloat(valRaw);
      if (!Number.isNaN(n)) state.maxBingeHours = n;
      continue;
    }

    if (field === 'lang' && op === ':') {
      for (const item of splitList(valLow)) {
        if (item.startsWith('!')) state.excludeLanguages.push(item.slice(1));
        else if (neg) state.excludeLanguages.push(item);
        else state.languages.push(item);
      }
      continue;
    }

    if (field === 'country' && op === ':') {
      state.countries.push(...splitList(valRaw.toUpperCase()));
      continue;
    }
    if (field === 'cert' && op === ':') {
      state.certifications.push(...splitList(valRaw.toUpperCase()));
      continue;
    }
    if (field === 'provider' && op === ':') {
      state.providers.push(...splitList(valRaw));
      continue;
    }
    if (field === 'award' && op === ':') {
      state.awards.push(...splitList(valRaw));
      continue;
    }
    if (field === 'source' && op === ':') {
      state.sourceMaterials.push(...splitList(valRaw));
      continue;
    }
    if (field === 'demo' && op === ':') {
      state.demographics.push(...splitList(valRaw));
      continue;
    }
    if (field === 'studio' && op === ':') {
      state.studios.push(...splitList(valRaw));
      continue;
    }
    if (field === 'network' && op === ':') {
      state.networks.push(...splitList(valRaw));
      continue;
    }
    if (['dir', 'director', 'writer', 'composer', 'dp', 'cast', 'person'].includes(field) && op === ':') {
      state.people.push(...splitList(valRaw));
      if (field === 'dir' || field === 'director') state.peopleRole = 'director';
      else if (field === 'writer') state.peopleRole = 'writer';
      else if (field === 'composer') state.peopleRole = 'composer';
      else if (field === 'dp') state.peopleRole = 'cinematographer';
      else if (field === 'cast') state.peopleRole = 'actor';
      continue;
    }

    if (field === 'pacing') {
      const rng = valRaw.match(/^(\d+)\.\.(\d+)$/);
      if (rng) {
        state.minPacing = Number(rng[1]);
        state.maxPacing = Number(rng[2]);
      }
      continue;
    }
    if (field === 'tone') {
      const rng = valRaw.match(/^(\d+)\.\.(\d+)$/);
      if (rng) {
        state.minTone = Number(rng[1]);
        state.maxTone = Number(rng[2]);
      }
      continue;
    }
    if (field === 'gem' && op === ':') {
      state.hiddenGemsOnly = valLow === 'true' || valLow === '1' || valLow === 'yes';
      continue;
    }
    if (field === 'adult' && op === ':') {
      state.includeAdult = valLow === 'true' || valLow === '1' || valLow === 'yes';
      continue;
    }
    if (field === 'unwatched' && op === ':') {
      state.watchStatus = 'unwatched';
      continue;
    }
    if (field === 'status' && op === ':') {
      if (['unwatched', 'watched', 'watching', 'plan', 'dropped', 'favorite'].includes(valLow)) {
        state.watchStatus = valLow as FilterAST['watchStatus'];
      } else {
        state.statuses.push(valRaw);
      }
      continue;
    }
    if (field === 'bw' && op === ':') {
      state.bwOnly = valLow === 'true' || valLow === '1';
      continue;
    }
    if (field === 'solo' && op === ':') {
      state.standaloneOnly = valLow === 'true' || valLow === '1';
      continue;
    }
    if (field === 'fav' && op === ':') {
      if (valLow === 'true' || valLow === '1') state.watchStatus = 'favorite';
      continue;
    }

    textParts.push(tok);
  }

  state.q = textParts.join(' ').trim();
  // Deduplicate array fields
  state.kinds = [...new Set(state.kinds)] as MediaKind[];
  state.excludeKinds = [...new Set(state.excludeKinds)] as MediaKind[];
  state.categories = [...new Set(state.categories)];
  state.excludeCategories = [...new Set(state.excludeCategories)];
  state.genres = [...new Set(state.genres)];
  state.excludeGenres = [...new Set(state.excludeGenres)];
  state.subgenres = [...new Set(state.subgenres)];
  state.excludeSubgenres = [...new Set(state.excludeSubgenres)];
  state.tags = [...new Set(state.tags)];
  state.excludeTags = [...new Set(state.excludeTags)];
  state.people = [...new Set(state.people)];
  state.languages = [...new Set(state.languages)];
  state.excludeLanguages = [...new Set(state.excludeLanguages)];
  return state;
}

/**
 * Serializes a FilterAST back into a readable Power Query DSL string
 * so sidebar clicks and top query bar stay cleanly 2-way synced.
 */
export function formatDsl(ast: FilterAST): string {
  const parts: string[] = [];
  if (ast.q) parts.push(ast.q);
  if (ast.kinds.length) parts.push(`kind:${ast.kinds.join(',')}`);
  if (ast.excludeKinds.length) parts.push(`-kind:${ast.excludeKinds.join(',')}`);
  if (ast.categories.length) parts.push(`cat:${ast.categories.join(ast.categoryMode === 'all' ? '+' : ',')}`);
  if (ast.excludeCategories.length) parts.push(`-cat:${ast.excludeCategories.join(',')}`);
  if (ast.genres.length) {
    parts.push(`genre:${ast.genres.join(ast.genreMode === 'all' ? '+' : ',')}`);
  }
  if (ast.excludeGenres.length) parts.push(`-genre:${ast.excludeGenres.join(',')}`);
  if (ast.subgenres.length) {
    parts.push(`sub:${ast.subgenres.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(ast.subgenreMode === 'all' ? '+' : ',')}`);
  }
  if (ast.excludeSubgenres.length) parts.push(`-sub:${ast.excludeSubgenres.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.tags.length) parts.push(`tag:${ast.tags.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(ast.tagMode === 'all' ? '+' : ',')}`);
  if (ast.excludeTags.length) parts.push(`-tag:${ast.excludeTags.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.minImdb !== null && ast.maxImdb !== null) parts.push(`imdb:${ast.minImdb}..${ast.maxImdb}`);
  else if (ast.minImdb !== null) parts.push(`imdb>=${ast.minImdb}`);
  else if (ast.maxImdb !== null) parts.push(`imdb<=${ast.maxImdb}`);
  if (ast.minTmdb !== null && ast.maxTmdb !== null) parts.push(`tmdb:${ast.minTmdb}..${ast.maxTmdb}`);
  else if (ast.minTmdb !== null) parts.push(`tmdb>=${ast.minTmdb}`);
  else if (ast.maxTmdb !== null) parts.push(`tmdb<=${ast.maxTmdb}`);
  if (ast.minRt !== null && ast.maxRt !== null) parts.push(`rt:${ast.minRt}..${ast.maxRt}`);
  else if (ast.minRt !== null) parts.push(`rt>=${ast.minRt}`);
  else if (ast.maxRt !== null) parts.push(`rt<=${ast.maxRt}`);
  if (ast.minMetacritic !== null && ast.maxMetacritic !== null) parts.push(`mc:${ast.minMetacritic}..${ast.maxMetacritic}`);
  else if (ast.minMetacritic !== null) parts.push(`mc>=${ast.minMetacritic}`);
  else if (ast.maxMetacritic !== null) parts.push(`mc<=${ast.maxMetacritic}`);
  if (ast.minAnilist !== null && ast.maxAnilist !== null) parts.push(`anilist:${ast.minAnilist}..${ast.maxAnilist}`);
  else if (ast.minAnilist !== null) parts.push(`anilist>=${ast.minAnilist}`);
  else if (ast.maxAnilist !== null) parts.push(`anilist<=${ast.maxAnilist}`);
  if (ast.minMal !== null && ast.maxMal !== null) parts.push(`mal:${ast.minMal}..${ast.maxMal}`);
  else if (ast.minMal !== null) parts.push(`mal>=${ast.minMal}`);
  else if (ast.maxMal !== null) parts.push(`mal<=${ast.maxMal}`);
  if (ast.minVotes !== null && ast.maxVotes !== null) parts.push(`votes:${ast.minVotes}..${ast.maxVotes}`);
  else if (ast.minVotes !== null) parts.push(`votes>=${ast.minVotes}`);
  else if (ast.maxVotes !== null) parts.push(`votes<=${ast.maxVotes}`);
  if (ast.minYear !== null && ast.maxYear !== null) parts.push(`year:${ast.minYear}..${ast.maxYear}`);
  else if (ast.minYear !== null) parts.push(`year>=${ast.minYear}`);
  else if (ast.maxYear !== null) parts.push(`year<=${ast.maxYear}`);
  if (ast.maxRuntime !== null) parts.push(`max:${ast.maxRuntime}`);
  if (ast.minRuntime !== null) parts.push(`min:${ast.minRuntime}`);
  if (ast.maxBingeHours !== null) parts.push(`binge<=${ast.maxBingeHours}`);
  if (ast.languages.length) parts.push(`lang:${ast.languages.join(',')}`);
  if (ast.excludeLanguages.length) parts.push(`-lang:${ast.excludeLanguages.join(',')}`);
  if (ast.countries.length) parts.push(`country:${ast.countries.join(',')}`);
  if (ast.certifications.length) parts.push(`cert:${ast.certifications.join(',')}`);
  if (ast.providers.length) parts.push(`provider:${ast.providers.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.awards.length) parts.push(`award:${ast.awards.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.sourceMaterials.length) parts.push(`source:${ast.sourceMaterials.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.demographics.length) parts.push(`demo:${ast.demographics.join(',')}`);
  if (ast.people.length) {
    const k = ast.peopleRole === 'director' ? 'dir' : ast.peopleRole === 'any' ? 'person' : ast.peopleRole;
    for (const p of ast.people) parts.push(`${k}:${p.includes(' ') ? `"${p}"` : p}`);
  }
  if (ast.studios.length) parts.push(`studio:${ast.studios.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.networks.length) parts.push(`network:${ast.networks.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(',')}`);
  if (ast.minPacing !== null || ast.maxPacing !== null) {
    parts.push(`pacing:${ast.minPacing ?? 0}..${ast.maxPacing ?? 100}`);
  }
  if (ast.minTone !== null || ast.maxTone !== null) {
    parts.push(`tone:${ast.minTone ?? 0}..${ast.maxTone ?? 100}`);
  }
  if (ast.hiddenGemsOnly) parts.push('gem:true');
  if (ast.includeAdult) parts.push('adult:true');
  if (ast.watchStatus !== 'all') parts.push(`status:${ast.watchStatus}`);
  if (ast.bwOnly) parts.push('bw:true');
  if (ast.standaloneOnly) parts.push('solo:true');
  return parts.join(' ');
}

export function serializeFilterToSearchParams(ast: FilterAST): URLSearchParams {
  const params = new URLSearchParams();
  const dsl = formatDsl(ast);
  if (dsl) params.set('q', dsl);
  if (ast.sort !== 'weighted') params.set('sort', ast.sort);
  if (ast.country !== 'IN') params.set('country', ast.country);
  if (ast.page > 1) params.set('page', String(ast.page));
  return params;
}
