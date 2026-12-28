import React, { createContext, useContext, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Search, ShieldAlert } from 'lucide-react';
import type { FacetBucket, FilterAST, MediaKind, PeopleRole } from '@watchindex/shared';
import { hasAnyOrLogic, useApp } from '../theme';

interface FilterWorkbenchProps {
  filter: FilterAST;
  facets: Record<string, FacetBucket[]>;
  onChange: (next: Partial<FilterAST>) => void;
  onReset: () => void;
}

const PRIMARY_KINDS: Array<{ id: MediaKind; label: string }> = [
  { id: 'movie', label: 'Movie' },
  { id: 'series', label: 'Series' },
  { id: 'miniseries', label: 'Miniseries' },
  { id: 'short', label: 'Short' },
  { id: 'ova', label: 'OVA' },
  { id: 'ona', label: 'ONA' },
];

const CATEGORIES = [
  { id: 'anime', label: 'Anime' },
  { id: 'live_action', label: 'Live Action' },
  { id: 'arthouse', label: 'Arthouse' },
  { id: 'kdrama', label: 'K-Drama' },
  { id: 'bollywood_indian', label: 'Indian' },
  { id: 'western_animation', label: 'Animation' },
  { id: 'documentary', label: 'Documentary' },
  { id: 'black_and_white', label: 'B&W' },
];

const GENRES = [
  'Drama', 'Comedy', 'Romance', 'Thriller', 'Mystery', 'Crime', 'Sci-Fi', 'Fantasy',
  'Action', 'Adventure', 'Horror', 'Animation', 'History', 'War', 'Family', 'Music',
];

const SUBGENRES = [
  'Rom-Com', 'Slow Burn', 'Neo-Noir', 'Psychological', 'Slice of Life', 'Indie',
  'Time Loop', 'Dystopian', 'Whodunit', 'Cozy', 'Satire', 'Visual Feast', 'Period Piece', 'Surreal',
];

const PROVIDERS_BY_COUNTRY: Record<string, string[]> = {
  IN: ['Netflix', 'Prime Video', 'JioHotstar', 'MUBI', 'Crunchyroll', 'SonyLIV', 'Apple TV+', 'Apple TV'],
  US: ['Netflix', 'Max', 'Criterion', 'Hulu', 'Apple TV+', 'Crunchyroll', 'Prime Video', 'Disney+'],
  UK: ['MUBI', 'BFI Player', 'Netflix', 'Disney+', 'Prime Video', 'Crunchyroll', 'Apple TV+'],
};

const CERTS_BY_COUNTRY: Record<string, string[]> = {
  IN: ['U', 'U/A', 'A'],
  US: ['G', 'PG', 'PG-13', 'R', 'TV-14', 'TV-MA'],
  UK: ['U', 'PG', '12A', '15', '18'],
};

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'cn', label: 'Cantonese' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'ta', label: 'Tamil' },
];

const ORIGIN_COUNTRIES = ['IN', 'US', 'JP', 'KR', 'GB', 'FR', 'DE', 'ES', 'IT', 'HK', 'CA'];

const AWARDS = ['Oscar', 'Cannes', 'BAFTA', 'Venice', 'National Film'];

const FILTER_GROUPS: Record<string, { id: string; keywords: string; keys: Array<keyof FilterAST> }> = {
  'Format & Axis': {
    id: 'format',
    keywords: 'movie film series miniseries short ova ona anime animation documentary india k-drama arthouse black and white format',
    keys: ['kinds', 'excludeKinds', 'categories', 'excludeCategories', 'statuses'],
  },
  Genres: {
    id: 'genres',
    keywords: `${GENRES.join(' ')} genre match and or`,
    keys: ['genres', 'excludeGenres'],
  },
  'Subgenres & Vibes': {
    id: 'subgenres',
    keywords: `${SUBGENRES.join(' ')} subgenre mood vibe match and or`,
    keys: ['subgenres', 'excludeSubgenres'],
  },
  'Scores & Quality': {
    id: 'scores',
    keywords: 'imdb ratings votes critic rotten tomatoes rt metacritic mc anilist mal myanimelist hidden gems tmdb score',
    keys: [
      'minImdb', 'maxImdb', 'minVotes', 'maxVotes',
      'minTmdb', 'maxTmdb', 'minRt', 'maxRt',
      'minMetacritic', 'maxMetacritic',
      'minAnilist', 'maxAnilist', 'minMal', 'maxMal',
      'minGem', 'hasCriticsScore', 'hiddenGemsOnly',
    ],
  },
  Availability: {
    id: 'availability',
    keywords: 'provider streaming netflix prime video jiohotstar hotstar mubi apple tv crunchyroll sonyliv certification cert country region rent buy free',
    keys: ['providers', 'providerMode', 'certifications'],
  },
  'Era & Runtime': {
    id: 'era',
    keywords: 'year release date duration minutes runtime binge hours anime season decade short long',
    keys: ['minYear', 'maxYear', 'minRuntime', 'maxRuntime', 'maxBingeHours', 'animeSeason'],
  },
  'Language & Origin': {
    id: 'language',
    keywords: `${LANGUAGES.map((l) => l.label).join(' ')} language origin country`,
    keys: ['languages', 'excludeLanguages', 'countries'],
  },
  'Pacing & Tone Spectrum': {
    keywords: 'fast slow burn kinetic dark light tone mood pacing spectrum',
    id: 'pacing',
    keys: ['minPacing', 'maxPacing', 'minTone', 'maxTone'],
  },
  'People & Collaborators': {
    id: 'people',
    keywords: 'director cast crew writer screenwriter actor voice cinematographer composer creator collaborator people',
    keys: ['people'],
  },
  'Studios, Tags & Anime': {
    id: 'tags',
    keywords: 'studio network spoiler blur tags anime rank demographic source material movement',
    keys: ['studios', 'networks', 'tags', 'excludeTags', 'anilistMinRank', 'hideSpoilers', 'sourceMaterials', 'demographics', 'movements'],
  },
  'Awards & Print Flags': {
    id: 'awards',
    keywords: 'oscars cannes bafta venice award winner black and white standalone franchise',
    keys: ['awards', 'winnerOnly', 'bwOnly', 'standaloneOnly'],
  },
  'My Watch Status': {
    id: 'watch',
    keywords: 'watched unwatched plan watching dropped favorite status personal',
    keys: ['watchStatus'],
  },
};

function countKeyActive(filter: FilterAST, key: keyof FilterAST): number {
  const val = filter[key];
  if (key === 'providerMode') return val === 'any' ? 0 : 1;
  if (key === 'anilistMinRank') return val !== 60 ? 1 : 0;
  if (key === 'hideSpoilers') return val === false ? 1 : 0;
  if (key === 'watchStatus') return val === 'all' ? 0 : 1;
  if (Array.isArray(val)) return val.length;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return 1;
  if (typeof val === 'string') return val.trim() ? 1 : 0;
  return 0;
}

export function countActiveFilters(filter: FilterAST): number {
  let total = countKeyActive(filter, 'includeAdult');
  for (const group of Object.values(FILTER_GROUPS)) {
    for (const k of group.keys) {
      total += countKeyActive(filter, k);
    }
  }
  return total;
}

function matchesGroup(query: string, title: string, keywords: string): boolean {
  if (!query) return true;
  const hay = `${title} ${keywords}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((tok) => hay.includes(tok));
}

function cycleTriState(
  val: string,
  include: string[],
  exclude: string[],
): { include: string[]; exclude: string[] } {
  if (include.includes(val)) {
    return { include: include.filter((v) => v !== val), exclude: [...exclude, val] };
  }
  if (exclude.includes(val)) {
    return { include, exclude: exclude.filter((v) => v !== val) };
  }
  return { include: [...include, val], exclude };
}

const WorkbenchContext = createContext<{ search: string; filter: FilterAST }>({
  search: '',
  filter: {} as FilterAST,
});

const FilterGroup: React.FC<{
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, defaultOpen = false, children }) => {
  const { search, filter } = useContext(WorkbenchContext);
  const [open, setOpen] = useState(defaultOpen);
  const meta = FILTER_GROUPS[title];
  const visible = meta ? matchesGroup(search, title, meta.keywords) : true;
  const activeCount = useMemo(
    () => (meta ? meta.keys.reduce((acc, k) => acc + countKeyActive(filter, k), 0) : 0),
    [meta, filter],
  );

  if (!visible) return null;
  const expanded = Boolean(search) || open;

  return (
    <section className="filter-group">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expanded}
        className="filter-group-toggle"
      >
        <span className="flex items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-[var(--primary-text)]" />
          ) : (
            <ChevronRight className="h-4 w-4 text-[var(--on-surface-variant)]" />
          )}
          <span>{title}</span>
        </span>
        {activeCount > 0 && <span className="filter-count">{activeCount}</span>}
      </button>
      {expanded && <div className="pb-3 pt-1">{children}</div>}
    </section>
  );
};

export const FilterWorkbench: React.FC<FilterWorkbenchProps> = ({
  filter,
  facets,
  onChange,
  onReset,
}) => {
  const { filterLogicDefaults } = useApp();
  const [search, setSearch] = useState('');
  const [personInput, setPersonInput] = useState('');
  const [studioInput, setStudioInput] = useState('');
  const [networkInput, setNetworkInput] = useState('');
  const [tagInput, setTagInput] = useState('');

  const trimmed = search.trim().toLowerCase();
  const totalActive = countActiveFilters(filter);
  const usingOr = hasAnyOrLogic(filterLogicDefaults);
  const adultVisible = !trimmed || matchesGroup(trimmed, 'Content safety adult titles', 'adult imdb isadult 18+ mature');
  const anyGroupMatches =
    !trimmed ||
    adultVisible ||
    Object.entries(FILTER_GROUPS).some(([title, meta]) => matchesGroup(trimmed, title, meta.keywords));

  const facetCount = (key: string, val: string): number | undefined => {
    const match = (facets[key] ?? []).find((b) => b.value.toLowerCase() === val.toLowerCase());
    return match?.count;
  };

  const providers = PROVIDERS_BY_COUNTRY[filter.country] ?? PROVIDERS_BY_COUNTRY.IN;
  const certs = CERTS_BY_COUNTRY[filter.country] ?? CERTS_BY_COUNTRY.IN;

  return (
    <WorkbenchContext.Provider value={{ search: trimmed, filter }}>
      <div className="filter-workbench">
        {/* Searchable Find a filter input */}
        <div className="relative mb-2.5">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface-variant)]"
          />
          <input
            type="search"
            aria-label="Find a filter"
            placeholder="Find a filter…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="wi-input w-full py-2 pl-9 pr-3 text-[13px]"
          />
        </div>

        {/* Active filter count + quick reset */}
        <div className="mb-2.5 flex min-h-6 items-center justify-between gap-2 text-xs font-medium text-[var(--on-surface-variant)]">
          <span role="status" className="tabular-nums">
            {totalActive > 0
              ? `${totalActive} active ${totalActive === 1 ? 'filter' : 'filters'}`
              : 'No filters applied'}
          </span>
          {totalActive > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="font-semibold text-[var(--primary-text)] hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Subtle one-line status linking to Settings for AND/OR rules */}
        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-[8px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-2.5 py-1.5 text-xs">
          <span className="font-medium text-[var(--on-surface-variant)]">
            Logic:{' '}
            <strong className={usingOr ? 'text-[#825210]' : 'text-[var(--primary-text)]'}>
              {usingOr ? 'Custom OR (AND first)' : 'AND everywhere'}
            </strong>
          </span>
          <Link to="/settings" className="shrink-0 font-semibold text-[var(--primary-text)] hover:underline">
            Settings →
          </Link>
        </div>

        {/* Collapsible help guide for tri-state chips */}
        <details className="filter-help mb-2.5 text-xs text-[var(--on-surface-variant)]">
          <summary className="cursor-pointer font-semibold text-[var(--on-surface)]">
            How filter chips work
          </summary>
          <p className="mt-1.5 leading-relaxed">
            Click once to include, twice to exclude, and a third time to clear. Change{' '}
            <strong className="text-[var(--on-surface)]">AND</strong> /{' '}
            <strong className="text-[var(--on-surface)]">OR</strong> rules anytime in Settings.
          </p>
          <div className="mt-2 flex gap-1.5">
            <span className="chip chip-active">Included</span>
            <span className="chip chip-exclude">Excluded</span>
          </div>
        </details>

        {!anyGroupMatches && (
          <p className="py-3 text-sm text-[var(--on-surface-variant)]">
            No filter groups match. Try “year”, “director”, “metacritic”, or “Netflix”.
          </p>
        )}

        {/* 1. Format & Axis */}
        <FilterGroup title="Format & Axis" defaultOpen>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="filter-field-label">Format</span>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {PRIMARY_KINDS.map((k) => {
              const inc = filter.kinds.includes(k.id);
              const exc = filter.excludeKinds.includes(k.id);
              const cnt = facetCount('kind', k.id);
              return (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={inc || exc}
                  onClick={() => {
                    const res = cycleTriState(k.id, filter.kinds, filter.excludeKinds);
                    onChange({ kinds: res.include as MediaKind[], excludeKinds: res.exclude as MediaKind[], page: 1 });
                  }}
                  className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
                >
                  <span>{k.label}</span>
                  {cnt !== undefined && <span className="text-[11px] tabular-nums opacity-75">{cnt.toLocaleString()}</span>}
                </button>
              );
            })}
          </div>
          <div className="mb-1.5">
            <span className="filter-field-label">Categories</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const inc = filter.categories.includes(c.id);
              const exc = filter.excludeCategories.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={inc || exc}
                  onClick={() => {
                    const res = cycleTriState(c.id, filter.categories, filter.excludeCategories);
                    onChange({ categories: res.include, excludeCategories: res.exclude, page: 1 });
                  }}
                  className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </FilterGroup>

        {/* 2. Genres */}
        <FilterGroup title="Genres" defaultOpen>
          <div className="flex flex-wrap gap-1.5">
            {GENRES.map((g) => {
              const inc = filter.genres.includes(g);
              const exc = filter.excludeGenres.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={inc || exc}
                  onClick={() => {
                    const res = cycleTriState(g, filter.genres, filter.excludeGenres);
                    onChange({ genres: res.include, excludeGenres: res.exclude, page: 1 });
                  }}
                  className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </FilterGroup>

        {/* 3. Subgenres & Vibes */}
        <FilterGroup title="Subgenres & Vibes" defaultOpen>
          <div className="flex flex-wrap gap-1.5">
            {SUBGENRES.map((s) => {
              const inc = filter.subgenres.includes(s);
              const exc = filter.excludeSubgenres.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={inc || exc}
                  onClick={() => {
                    const res = cycleTriState(s, filter.subgenres, filter.excludeSubgenres);
                    onChange({ subgenres: res.include, excludeSubgenres: res.exclude, page: 1 });
                  }}
                  className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </FilterGroup>

        {/* 4. Scores & Quality */}
        <FilterGroup title="Scores & Quality" defaultOpen>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="filter-field-label">IMDb min</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                placeholder="e.g. 7.5"
                value={filter.minImdb ?? ''}
                onChange={(e) => onChange({ minImdb: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">IMDb max</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                placeholder="10.0"
                value={filter.maxImdb ?? ''}
                onChange={(e) => onChange({ maxImdb: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">Votes min</span>
              <input
                type="number"
                step={1000}
                placeholder="e.g. 5000"
                value={filter.minVotes ?? ''}
                onChange={(e) => onChange({ minVotes: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">Votes max</span>
              <input
                type="number"
                step={1000}
                placeholder="Any"
                value={filter.maxVotes ?? ''}
                onChange={(e) => onChange({ maxVotes: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">TMDB min</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                placeholder="e.g. 7.0"
                value={filter.minTmdb ?? ''}
                onChange={(e) => onChange({ minTmdb: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">TMDB max</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                placeholder="10.0"
                value={filter.maxTmdb ?? ''}
                onChange={(e) => onChange({ maxTmdb: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">RT % min</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 80"
                value={filter.minRt ?? ''}
                onChange={(e) => onChange({ minRt: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">RT % max</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="100"
                value={filter.maxRt ?? ''}
                onChange={(e) => onChange({ maxRt: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">Metacritic min</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 75"
                value={filter.minMetacritic ?? ''}
                onChange={(e) => onChange({ minMetacritic: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">Metacritic max</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="100"
                value={filter.maxMetacritic ?? ''}
                onChange={(e) => onChange({ maxMetacritic: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">AniList % min</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 80"
                value={filter.minAnilist ?? ''}
                onChange={(e) => onChange({ minAnilist: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">AniList % max</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="100"
                value={filter.maxAnilist ?? ''}
                onChange={(e) => onChange({ maxAnilist: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">MAL min</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                placeholder="e.g. 8.0"
                value={filter.minMal ?? ''}
                onChange={(e) => onChange({ minMal: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="filter-field-label">MAL max</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                placeholder="10.0"
                value={filter.maxMal ?? ''}
                onChange={(e) => onChange({ maxMal: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
          </div>
          <p className="mt-2 text-[11px] leading-snug text-[var(--on-surface-variant)]">
            RT, Metacritic, AniList & MAL currently cover seed titles until OMDb & anime score enrichment run.
          </p>
          <div className="mt-2.5 space-y-2">
            <label className="flex cursor-pointer items-center justify-between text-[13px] font-medium text-[var(--on-surface)]">
              <span>Hidden gems (IMDb ≥ 7.6, ≤ 120k votes)</span>
              <input
                type="checkbox"
                checked={filter.hiddenGemsOnly}
                onChange={(e) => onChange({ hiddenGemsOnly: e.target.checked, page: 1 })}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-[13px] font-medium text-[var(--on-surface)]">
              <span>Has critics score (RT / Metacritic)</span>
              <input
                type="checkbox"
                checked={filter.hasCriticsScore}
                onChange={(e) => onChange({ hasCriticsScore: e.target.checked, page: 1 })}
              />
            </label>
          </div>
        </FilterGroup>

        {/* 5. Availability */}
        <FilterGroup title="Availability" defaultOpen>
          <div className="mb-2">
            <span className="filter-field-label">Providers ({filter.country})</span>
          </div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {(['any', 'flatrate', 'free', 'rent', 'buy'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ providerMode: mode, page: 1 })}
                className={`rounded-[7px] border px-2.5 py-1 text-xs font-semibold capitalize ${
                  filter.providerMode === mode
                    ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)]'
                }`}
              >
                {mode === 'flatrate' ? 'Stream' : mode}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {providers.map((p) => {
              const active = filter.providers.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange({
                      providers: active ? filter.providers.filter((x) => x !== p) : [...filter.providers, p],
                      page: 1,
                    })
                  }
                  className={`chip ${active ? 'chip-active' : ''}`}
                >
                  {p}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="filter-field-label">Cert ({filter.country}):</span>
            {certs.map((c) => {
              const active = filter.certifications.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange({
                      certifications: active
                        ? filter.certifications.filter((x) => x !== c)
                        : [...filter.certifications, c],
                      page: 1,
                    })
                  }
                  className={`chip tabular-nums ${active ? 'chip-active' : ''}`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </FilterGroup>

        {/* 6. Era & Runtime */}
        <FilterGroup title="Era & Runtime">
          <div className="grid grid-cols-2 gap-2.5">
            <label>
              <span className="filter-field-label">Year from</span>
              <input
                type="number"
                min={1890}
                max={2035}
                placeholder="1950"
                value={filter.minYear ?? ''}
                onChange={(e) => onChange({ minYear: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label>
              <span className="filter-field-label">Year to</span>
              <input
                type="number"
                min={1890}
                max={2035}
                placeholder="2026"
                value={filter.maxYear ?? ''}
                onChange={(e) => onChange({ maxYear: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label>
              <span className="filter-field-label">Min (min)</span>
              <input
                type="number"
                placeholder="0"
                value={filter.minRuntime ?? ''}
                onChange={(e) => onChange({ minRuntime: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label>
              <span className="filter-field-label">Max (min)</span>
              <input
                type="number"
                placeholder="100"
                value={filter.maxRuntime ?? ''}
                onChange={(e) => onChange({ maxRuntime: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
                className="wi-input mt-1 w-full px-2.5 py-1.5 tabular-nums"
              />
            </label>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[90, 100, 120].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ maxRuntime: filter.maxRuntime === m ? null : m, page: 1 })}
                className={`chip tabular-nums ${filter.maxRuntime === m ? 'chip-active' : ''}`}
              >
                ≤ {m}m
              </button>
            ))}
            {[1990, 2000, 2010, 2020].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() =>
                  onChange({
                    minYear: filter.minYear === d ? null : d,
                    maxYear: filter.minYear === d ? null : d + 9,
                    page: 1,
                  })
                }
                className={`chip tabular-nums ${filter.minYear === d && filter.maxYear === d + 9 ? 'chip-active' : ''}`}
              >
                {d}s
              </button>
            ))}
          </div>
          <label className="mt-3 block">
            <div className="flex justify-between text-[13px] font-medium text-[var(--on-surface)]">
              <span>Max binge hours (series/anime)</span>
              <span className="tabular-nums">{filter.maxBingeHours ? `≤ ${filter.maxBingeHours}h` : 'Any'}</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={filter.maxBingeHours ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChange({ maxBingeHours: v === 0 ? null : v, page: 1 });
              }}
              className="mt-1 w-full"
            />
          </label>
        </FilterGroup>

        {/* 7. Language & Origin */}
        <FilterGroup title="Language & Origin">
          <div className="mb-1.5">
            <span className="filter-field-label">Original language</span>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {LANGUAGES.map((l) => {
              const inc = filter.languages.includes(l.code);
              const exc = filter.excludeLanguages.includes(l.code);
              return (
                <button
                  key={l.code}
                  type="button"
                  aria-pressed={inc || exc}
                  onClick={() => {
                    const res = cycleTriState(l.code, filter.languages, filter.excludeLanguages);
                    onChange({ languages: res.include, excludeLanguages: res.exclude, page: 1 });
                  }}
                  className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
          <div className="mb-1.5">
            <span className="filter-field-label">Origin countries</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ORIGIN_COUNTRIES.map((cc) => {
              const active = filter.countries.includes(cc);
              return (
                <button
                  key={cc}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange({
                      countries: active ? filter.countries.filter((x) => x !== cc) : [...filter.countries, cc],
                      page: 1,
                    })
                  }
                  className={`chip ${active ? 'chip-active' : ''}`}
                >
                  {cc}
                </button>
              );
            })}
          </div>
        </FilterGroup>

        {/* 8. Pacing & Tone */}
        <FilterGroup title="Pacing & Tone Spectrum">
          <label className="block">
            <div className="flex justify-between text-[13px] font-medium text-[var(--on-surface)]">
              <span>Slow burn</span>
              <span className="tabular-nums">Kinetic ≤ {filter.maxPacing ?? 100}</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={filter.maxPacing ?? 100}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChange({ maxPacing: v === 100 ? null : v, page: 1 });
              }}
              className="mt-1 w-full"
            />
          </label>
          <label className="mt-3 block">
            <div className="flex justify-between text-[13px] font-medium text-[var(--on-surface)]">
              <span>Light / warm</span>
              <span className="tabular-nums">Dark / bleak ≤ {filter.maxTone ?? 100}</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={filter.maxTone ?? 100}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChange({ maxTone: v === 100 ? null : v, page: 1 });
              }}
              className="mt-1 w-full"
            />
          </label>
        </FilterGroup>

        {/* 9. People & Collaborators */}
        <FilterGroup title="People & Collaborators">
          <select
            value={filter.peopleRole}
            onChange={(e) => onChange({ peopleRole: e.target.value as PeopleRole, page: 1 })}
            className="wi-input mb-2 w-full px-2.5 py-1.5"
          >
            <option value="any">Any role</option>
            <option value="director">Director</option>
            <option value="writer">Screenwriter</option>
            <option value="creator">Creator / Showrunner</option>
            <option value="composer">Composer</option>
            <option value="cinematographer">Cinematographer</option>
            <option value="actor">Actor</option>
            <option value="voice_actor">Voice actor</option>
          </select>
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const val = personInput.trim();
              if (!val) return;
              onChange({ people: [...new Set([...filter.people, val])], page: 1 });
              setPersonInput('');
            }}
          >
            <input
              value={personInput}
              onChange={(e) => setPersonInput(e.target.value)}
              placeholder="e.g. Wong Kar-wai"
              className="wi-input flex-1 px-2.5 py-1.5"
            />
            <button type="submit" className="btn-ghost px-3 py-1.5 text-xs font-semibold">Add</button>
          </form>
          {filter.people.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {filter.people.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onChange({ people: filter.people.filter((x) => x !== p), page: 1 })}
                  className="chip chip-active"
                >
                  {p} ×
                </button>
              ))}
            </div>
          )}
        </FilterGroup>

        {/* 10. Studios, Tags & Anime */}
        <FilterGroup title="Studios, Tags & Anime">
          <div className="mb-1.5">
            <span className="filter-field-label">Studios</span>
          </div>
          <form
            className="mb-2 flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!studioInput.trim()) return;
              onChange({ studios: [...new Set([...filter.studios, studioInput.trim()])], page: 1 });
              setStudioInput('');
            }}
          >
            <input
              value={studioInput}
              onChange={(e) => setStudioInput(e.target.value)}
              placeholder="e.g. A24, Madhouse"
              className="wi-input flex-1 px-2.5 py-1.5"
            />
            <button type="submit" className="btn-ghost px-3 py-1.5 text-xs font-semibold">Add</button>
          </form>
          {filter.studios.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {filter.studios.map((s) => (
                <button key={s} type="button" onClick={() => onChange({ studios: filter.studios.filter((x) => x !== s), page: 1 })} className="chip chip-active">
                  {s} ×
                </button>
              ))}
            </div>
          )}

          <div className="mb-1.5">
            <span className="filter-field-label">Networks</span>
          </div>
          <form
            className="mb-2 flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!networkInput.trim()) return;
              onChange({ networks: [...new Set([...filter.networks, networkInput.trim()])], page: 1 });
              setNetworkInput('');
            }}
          >
            <input
              value={networkInput}
              onChange={(e) => setNetworkInput(e.target.value)}
              placeholder="e.g. HBO, tvN"
              className="wi-input flex-1 px-2.5 py-1.5"
            />
            <button type="submit" className="btn-ghost px-3 py-1.5 text-xs font-semibold">Add</button>
          </form>
          {filter.networks.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {filter.networks.map((n) => (
                <button key={n} type="button" onClick={() => onChange({ networks: filter.networks.filter((x) => x !== n), page: 1 })} className="chip chip-active">
                  {n} ×
                </button>
              ))}
            </div>
          )}

          <div className="mb-1.5">
            <span className="filter-field-label">Weighted tags / keywords</span>
          </div>
          <form
            className="mb-2 flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!tagInput.trim()) return;
              onChange({ tags: [...new Set([...filter.tags, tagInput.trim()])], page: 1 });
              setTagInput('');
            }}
          >
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="e.g. romcom, Dreams"
              className="wi-input flex-1 px-2.5 py-1.5"
            />
            <button type="submit" className="btn-ghost px-3 py-1.5 text-xs font-semibold">Add</button>
          </form>
          {filter.tags.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {filter.tags.map((t) => (
                <button key={t} type="button" onClick={() => onChange({ tags: filter.tags.filter((x) => x !== t), page: 1 })} className="chip chip-active">
                  {t} ×
                </button>
              ))}
            </div>
          )}

          <label className="mb-2 block">
            <div className="flex justify-between text-[13px] font-medium text-[var(--on-surface)]">
              <span>AniList min tag rank</span>
              <span className="tabular-nums">{filter.anilistMinRank}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={filter.anilistMinRank}
              onChange={(e) => onChange({ anilistMinRank: Number(e.target.value), page: 1 })}
              className="mt-1 w-full"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-[13px] font-medium text-[var(--on-surface)]">
            <span>Blur spoiler tags</span>
            <input
              type="checkbox"
              checked={filter.hideSpoilers}
              onChange={(e) => onChange({ hideSpoilers: e.target.checked, page: 1 })}
            />
          </label>
        </FilterGroup>

        {/* 11. Awards & Print Flags */}
        <FilterGroup title="Awards & Print Flags">
          <div className="mb-1.5">
            <span className="filter-field-label">Awards</span>
          </div>
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {AWARDS.map((a) => {
              const active = filter.awards.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange({
                      awards: active ? filter.awards.filter((x) => x !== a) : [...filter.awards, a],
                      page: 1,
                    })
                  }
                  className={`chip ${active ? 'chip-active' : ''}`}
                >
                  {a}
                </button>
              );
            })}
          </div>
          <div className="space-y-2 text-[13px] font-medium text-[var(--on-surface)]">
            <label className="flex cursor-pointer items-center justify-between">
              <span>Winners only</span>
              <input type="checkbox" checked={filter.winnerOnly} onChange={(e) => onChange({ winnerOnly: e.target.checked, page: 1 })} />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span>Black & white print</span>
              <input type="checkbox" checked={filter.bwOnly} onChange={(e) => onChange({ bwOnly: e.target.checked, page: 1 })} />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span>Standalone only (no franchise)</span>
              <input type="checkbox" checked={filter.standaloneOnly} onChange={(e) => onChange({ standaloneOnly: e.target.checked, page: 1 })} />
            </label>
          </div>
        </FilterGroup>

        {/* 12. My Watch Status */}
        <FilterGroup title="My Watch Status">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'unwatched', 'plan', 'watching', 'watched', 'dropped', 'favorite'] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={filter.watchStatus === st}
                onClick={() => onChange({ watchStatus: st, page: 1 })}
                className={`chip capitalize ${filter.watchStatus === st ? 'chip-active' : ''}`}
              >
                {st}
              </button>
            ))}
          </div>
        </FilterGroup>

        {adultVisible && (
          <div className="mt-3 rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-container)] p-3">
            <label className="flex cursor-pointer items-start justify-between gap-2 text-[13px]">
              <span className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
                <span>
                  <span className="block font-semibold text-[var(--on-surface)]">Include IMDb isAdult = 1</span>
                  <span className="block text-[11px] text-[var(--on-surface-variant)]">
                    Off by default. Mainstream A/R titles always show.
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={filter.includeAdult}
                onChange={(e) => onChange({ includeAdult: e.target.checked, page: 1 })}
                className="mt-0.5"
              />
            </label>
          </div>
        )}
      </div>
    </WorkbenchContext.Provider>
  );
};
