import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookmarkPlus,
  Dice5,
  Image as ImageIcon,
  ImageOff,
  LayoutGrid,
  List,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Table2,
  Undo2,
  X,
} from 'lucide-react';
import {
  DEFAULT_FILTER,
  FilterASTSchema,
  formatDsl,
  formatRuntimeLabel,
  parseDsl,
  type FacetBucket,
  type FilterAST,
  type SortKey,
  type TitleSummary,
  type ViewMode,
} from '@watchindex/shared';
import { api } from '../lib/api';
import { useApp } from '../theme';
import { FilterWorkbench, countActiveFilters } from '../components/FilterWorkbench';
import { TitleCard } from '../components/TitleCard';
import { ShelfDialog } from '../components/ShelfDialog';

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'weighted', label: 'Bayesian Weighted' },
  { value: 'imdb', label: 'IMDb Rating' },
  { value: 'votes', label: 'IMDb Votes' },
  { value: 'gem', label: 'Hidden Gem Score' },
  { value: 'rt', label: 'Rotten Tomatoes' },
  { value: 'metacritic', label: 'Metacritic Score' },
  { value: 'anilist', label: 'AniList Score' },
  { value: 'mal', label: 'MAL Score' },
  { value: 'year_desc', label: 'Newest First' },
  { value: 'year_asc', label: 'Oldest First' },
  { value: 'runtime_asc', label: 'Shortest Runtime' },
  { value: 'binge_asc', label: 'Shortest Binge' },
  { value: 'roi', label: 'Box-Office ROI' },
  { value: 'title', label: 'Title A–Z' },
];

export const ExplorerPage: React.FC = () => {
  const { country, compareIds, toggleCompare, archivalPlatesOnly, setArchivalPlatesOnly, filterLogicDefaults, notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const shelfIdParam = searchParams.get('shelf');

  const [filter, setFilter] = useState<FilterAST>(() => {
    const rawQ = searchParams.get('q') ?? '';
    return parseDsl(rawQ, {
      ...DEFAULT_FILTER,
      ...filterLogicDefaults,
      country,
      sort: (searchParams.get('sort') as SortKey) || 'weighted',
    });
  });
  const [activeShelfName, setActiveShelfName] = useState<string | null>(null);
  const [saveShelfOpen, setSaveShelfOpen] = useState(false);
  const [history, setHistory] = useState<FilterAST[]>([]);
  const [dslDraft, setDslDraft] = useState<string>(() => searchParams.get('q') ?? formatDsl(filter));
  const [view, setView] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem('wi_explorer_view') as ViewMode | null;
      return saved && ['poster', 'compact', 'table'].includes(saved) ? saved : 'poster';
    } catch {
      return 'poster';
    }
  });
  const [hits, setHits] = useState<TitleSummary[]>([]);
  const [facets, setFacets] = useState<Record<string, FacetBucket[]>>({});
  const [meta, setMeta] = useState<{ totalHits: number; exactMatchCount?: number; searchMs: number; snapshotVersion: string }>({
    totalHits: 0,
    searchMs: 0,
    snapshotVersion: '',
  });
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Hydrate exact saved FilterAST when arriving via /explore?shelf=<id>
  useEffect(() => {
    if (!shelfIdParam) {
      setActiveShelfName(null);
      return;
    }
    let cancelled = false;
    api
      .getSavedFilter(shelfIdParam)
      .then((res) => {
        if (cancelled) return;
        const loadedAst = FilterASTSchema.parse(res.savedFilter.queryAst);
        setFilter(loadedAst);
        setDslDraft(formatDsl(loadedAst));
        setActiveShelfName(res.savedFilter.name);
      })
      .catch(() => {
        if (!cancelled) {
          setActiveShelfName(null);
          notify('Smart shelf could not be loaded.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [shelfIdParam, notify]);

  // Sync country switches & filter logic defaults from Settings/Theme
  useEffect(() => {
    if (shelfIdParam) return;
    setFilter((prev) => ({
      ...prev,
      ...filterLogicDefaults,
      country,
    }));
  }, [country, filterLogicDefaults, shelfIdParam]);

  const switchView = (next: ViewMode) => {
    setView(next);
    try {
      localStorage.setItem('wi_explorer_view', next);
    } catch {}
  };

  const applyFilterPatch = useCallback(
    (patch: Partial<FilterAST>) => {
      const next: FilterAST = { ...filter, ...patch };
      const dsl = formatDsl(next);
      setHistory((h) => [...h.slice(-9), filter]);
      setFilter(next);
      setDslDraft(dsl);
      setActiveShelfName(null);
      const sp = new URLSearchParams();
      if (dsl) sp.set('q', dsl);
      if (next.sort !== 'weighted') sp.set('sort', next.sort);
      setSearchParams(sp, { replace: true });
    },
    [filter, setSearchParams],
  );

  const executeSearch = useCallback(async (activeFilter: FilterAST) => {
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setLoading(true);
    setSearchError(null);
    try {
      const res = await api.search(
        { filter: activeFilter, facetKeys: ['kind'] },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setHits(res.hits);
      setFacets(res.facets);
      setMeta({
        totalHits: res.meta.totalHits,
        exactMatchCount: res.meta.exactMatchCount,
        searchMs: res.meta.searchMs,
        snapshotVersion: res.meta.snapshotVersion,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Search request failed.';
      setSearchError(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void executeSearch(filter), 150);
    return () => {
      window.clearTimeout(timer);
      searchAbortRef.current?.abort();
    };
  }, [filter, executeSearch]);

  const handleDslSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseDsl(dslDraft, {
      ...DEFAULT_FILTER,
      ...filterLogicDefaults,
      country,
      sort: filter.sort,
    });
    setHistory((h) => [...h.slice(-9), filter]);
    setFilter(parsed);
    setActiveShelfName(null);
    const sp = new URLSearchParams();
    const formatted = formatDsl(parsed);
    if (formatted) sp.set('q', formatted);
    if (parsed.sort !== 'weighted') sp.set('sort', parsed.sort);
    setSearchParams(sp, { replace: true });
  };

  const handleUndo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFilter(prev);
    const dsl = formatDsl(prev);
    setDslDraft(dsl);
    setActiveShelfName(null);
    const sp = new URLSearchParams();
    if (dsl) sp.set('q', dsl);
    setSearchParams(sp, { replace: true });
  };

  const handleClear = () => {
    setHistory((h) => [...h.slice(-9), filter]);
    const clean = { ...DEFAULT_FILTER, ...filterLogicDefaults, country };
    setFilter(clean);
    setDslDraft('');
    setActiveShelfName(null);
    setSearchParams({}, { replace: true });
  };

  const handleSurprise = async () => {
    try {
      const res = await api.random(filter);
      if (res.hit) {
        notify(`Picked "${res.hit.title}" from ${meta.totalHits.toLocaleString()} matches`);
      } else {
        notify('No titles match the current filters.');
      }
    } catch {
      notify('Random pick failed.');
    }
  };

  const activeFilterCount = countActiveFilters(filter);

  return (
    <div className="space-y-4">
      {/* Top 2-way synced search & quick filters */}
      <div className="panel p-3.5 md:p-4">
        {activeShelfName && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-[8px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-3 py-1.5 text-xs">
            <span className="font-semibold text-[var(--primary-text)]">
              Opened Smart Shelf: {activeShelfName}
            </span>
            <button
              type="button"
              onClick={handleClear}
              className="text-[11px] font-medium text-[var(--primary-text)] hover:underline"
            >
              Clear shelf
            </button>
          </div>
        )}

        <form onSubmit={handleDslSubmit} className="flex flex-col gap-2 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--primary-text)]" />
            <input
              type="text"
              value={dslDraft}
              onChange={(e) => setDslDraft(e.target.value)}
              placeholder='kind:movie genre:comedy,rom-com max:100 lang:en  (or imdb>=8.0 dir:"Wong Kar-wai")'
              className="wi-input w-full py-2 pl-9 pr-3 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="submit" className="btn-primary px-3.5 py-2 text-xs">Apply DSL</button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={!history.length}
              className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Clear
            </button>
            <button
              type="button"
              onClick={() => setSaveShelfOpen(true)}
              className="btn-ghost inline-flex items-center gap-1 border-[var(--primary-border)] px-3 py-2 text-xs font-semibold text-[var(--primary-text)]"
            >
              <BookmarkPlus className="h-3.5 w-3.5" /> Save Shelf
            </button>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>
        </form>

        {/* Quick filter strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--outline-variant)] pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyFilterPatch({ kinds: filter.kinds.includes('movie') ? [] : ['movie'], page: 1 })}
              className={`chip ${filter.kinds.includes('movie') ? 'chip-active' : ''}`}
            >
              Movies
            </button>
            <button
              type="button"
              onClick={() => applyFilterPatch({ categories: filter.categories.includes('anime') ? [] : ['anime'], page: 1 })}
              className={`chip ${filter.categories.includes('anime') ? 'chip-active' : ''}`}
            >
              Anime
            </button>
            <button
              type="button"
              onClick={() => applyFilterPatch({ maxRuntime: filter.maxRuntime === 100 ? null : 100, page: 1 })}
              className={`chip tabular-nums ${filter.maxRuntime === 100 ? 'chip-active' : ''}`}
            >
              ≤ 100m
            </button>
            <button
              type="button"
              onClick={() => applyFilterPatch({ minImdb: filter.minImdb === 8 ? null : 8, page: 1 })}
              className={`chip tabular-nums ${filter.minImdb === 8 ? 'chip-active' : ''}`}
            >
              IMDb ≥ 8.0
            </button>
            <button
              type="button"
              onClick={() => applyFilterPatch({ watchStatus: filter.watchStatus === 'unwatched' ? 'all' : 'unwatched', page: 1 })}
              className={`chip ${filter.watchStatus === 'unwatched' ? 'chip-active' : ''}`}
            >
              Unwatched
            </button>
            {filter.includeAdult && (
              <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--warning)] bg-[#fef6e8] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                <ShieldAlert className="h-3 w-3" /> isAdult=1 on
              </span>
            )}
          </div>

          <div className="text-xs tabular-nums text-[var(--on-surface-variant)]">
            <strong className="font-semibold text-[var(--on-surface)]">{meta.totalHits.toLocaleString()}</strong> hits
            {meta.exactMatchCount !== undefined && meta.exactMatchCount < meta.totalHits && (
              <span className="ml-1.5 rounded-full border border-[var(--primary-border)] bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary-text)]">
                {meta.exactMatchCount.toLocaleString()} exact (AND) · {(meta.totalHits - meta.exactMatchCount).toLocaleString()} partial (OR)
              </span>
            )}{' '}
            · <span>{meta.searchMs} ms</span>
          </div>
        </div>
      </div>

      {/* Main Split: Left Filter Workbench + Results */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[316px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="panel sticky top-[72px] max-h-[calc(100vh-92px)] overflow-y-auto p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--on-surface)]">Filter Workbench</span>
              <span className="rounded-[6px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--on-surface-variant)]">
                {country}
              </span>
            </div>
            <FilterWorkbench filter={filter} facets={facets} onChange={applyFilterPatch} onReset={handleClear} />
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          {/* Toolbar: Sort, Random, Compare, Images On / Plates Only, Poster / Compact / Table */}
          <div className="panel flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Sort results"
                value={filter.sort}
                onChange={(e) => applyFilterPatch({ sort: e.target.value as SortKey, page: 1 })}
                className="wi-input px-2.5 py-1.5 text-xs"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleSurprise()}
                className="btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <Dice5 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Pick random</span>
              </button>

              {compareIds.length > 0 && (
                <Link
                  to="/compare"
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--primary-text)]"
                >
                  <Scale className="h-3.5 w-3.5" /> Compare ({compareIds.length})
                </Link>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !archivalPlatesOnly;
                  setArchivalPlatesOnly(next);
                  notify(next ? 'Text plates only (no external images)' : 'Poster images enabled');
                }}
                aria-pressed={!archivalPlatesOnly}
                title={archivalPlatesOnly ? 'Turn on TMDB/AniList poster images' : 'Switch to clean text plates'}
                className={`btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs ${
                  !archivalPlatesOnly ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)] font-semibold' : ''
                }`}
              >
                {archivalPlatesOnly ? <ImageOff className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{archivalPlatesOnly ? 'Plates Only' : 'Images On'}</span>
              </button>

              <div
                className="inline-flex rounded-[8px] border border-[var(--outline-variant)] bg-[var(--surface-container)] p-0.5"
                role="group"
                aria-label="View mode"
              >
                {([
                  { id: 'poster', label: 'Poster', icon: LayoutGrid },
                  { id: 'compact', label: 'Compact', icon: List },
                  { id: 'table', label: 'Table', icon: Table2 },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => switchView(m.id)}
                    aria-pressed={view === m.id}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-xs font-medium ${
                      view === m.id
                        ? 'bg-[var(--primary)] font-semibold text-[var(--on-primary)]'
                        : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                    }`}
                  >
                    <m.icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{m.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!loading && searchError && (
            <div
              role="alert"
              className="panel border-[var(--error-border)] bg-[var(--error-soft)] p-6 text-center"
            >
              <p className="font-display text-xl text-[var(--error)]">Could not load search results</p>
              <p className="mt-1.5 text-xs text-[var(--on-surface-variant)]">{searchError}</p>
              <button
                type="button"
                onClick={() => void executeSearch(filter)}
                className="btn-primary mt-4 px-4 py-2 text-xs"
              >
                Retry search
              </button>
            </div>
          )}

          {!loading && !searchError && hits.length === 0 && (
            <div className="panel p-10 text-center">
              <p className="font-display text-2xl text-[var(--on-surface)]">No titles match these filters.</p>
              <p className="mt-2 text-xs text-[var(--on-surface-variant)]">
                Try loosening IMDb score, runtime cap, or clearing excluded chips.
              </p>
              <button type="button" onClick={handleClear} className="btn-primary mt-4 px-4 py-2 text-xs">
                Reset all filters
              </button>
            </div>
          )}

          {loading && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-low)]" />
              ))}
            </div>
          )}

          {!loading && hits.length > 0 && view === 'poster' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
              {hits.map((t) => (
                <TitleCard key={t.uid} title={t} variant="poster" onUpdated={() => void executeSearch(filter)} />
              ))}
            </div>
          )}

          {!loading && hits.length > 0 && view === 'compact' && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {hits.map((t) => (
                <TitleCard key={t.uid} title={t} variant="compact" onUpdated={() => void executeSearch(filter)} />
              ))}
            </div>
          )}

          {!loading && hits.length > 0 && view === 'table' && (
            <div className="panel overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead className="border-b border-[var(--outline-variant)] bg-[var(--surface-high)] text-[11px] font-semibold text-[var(--on-surface-variant)]">
                  <tr>
                    <th className="px-3 py-2.5">Title</th>
                    <th className="px-2 py-2.5">Type</th>
                    <th className="px-2 py-2.5 text-right">Year</th>
                    <th className="px-2 py-2.5 text-right">Length</th>
                    <th className="px-2 py-2.5 text-right">IMDb</th>
                    <th className="px-2 py-2.5 text-right">Votes</th>
                    <th className="px-2 py-2.5 text-right">RT</th>
                    <th className="px-2 py-2.5 text-right">Gem</th>
                    <th className="px-2 py-2.5">Lang / Cert</th>
                    <th className="px-2 py-2.5">Genres</th>
                    <th className="px-2 py-2.5">{country} stream</th>
                    <th className="px-2 py-2.5 text-right">Compare</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--outline-variant)] bg-[var(--surface-low)]">
                  {hits.map((t) => {
                    const inCmp = compareIds.includes(t.uid);
                    return (
                      <tr key={t.uid} className="transition-colors hover:bg-[var(--surface-container)]">
                        <td className="px-3 py-2">
                          <Link to={`/title/${t.uid}`} className="font-semibold text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                            {t.title}
                          </Link>
                          {t.isAdult && (
                            <span className="ml-1.5 rounded-[5px] bg-[var(--error)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              isAdult=1
                            </span>
                          )}
                          <div className="truncate text-[11px] text-[var(--on-surface-variant)]">
                            {t.leadCredits.slice(0, 2).join(', ')}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-[11px] capitalize text-[var(--on-surface-variant)]">
                          {t.categoryTags.includes('anime') ? 'Anime' : t.kind.replace('_', ' ')}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.releaseYear ?? '—'}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-[11px]">
                          {formatRuntimeLabel(t.runtimeMin, t.episodeCount, t.totalBingeMin)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums font-bold text-[var(--primary-text)]">
                          {t.imdbRating?.toFixed(1) ?? '—'}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-[11px] text-[var(--on-surface-variant)]">
                          {t.imdbVotes >= 1000 ? `${Math.round(t.imdbVotes / 1000)}k` : t.imdbVotes}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.rtScore ? `${t.rtScore}%` : '—'}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.hiddenGemScore ?? '—'}</td>
                        <td className="px-2 py-2 text-[11px] uppercase text-[var(--on-surface-variant)]">
                          {t.originalLanguage ?? '—'}{t.cert ? ` · ${t.cert}` : ''}
                        </td>
                        <td className="max-w-[160px] truncate px-2 py-2 text-[11px] text-[var(--on-surface-variant)]">
                          {t.genres.slice(0, 2).join(', ')}
                        </td>
                        <td className="px-2 py-2 text-[11px] font-medium text-[var(--primary-text)]">
                          {t.providers[0]?.name ?? '—'}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            aria-label={`Compare ${t.title}`}
                            onClick={() => toggleCompare(t.uid)}
                            className={`rounded-[7px] border p-1.5 ${
                              inCmp
                                ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                                : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)]'
                            }`}
                          >
                            <Scale className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {meta.totalHits > filter.perPage && (
            <div className="panel flex items-center justify-between px-3 py-2.5 text-xs tabular-nums">
              <button
                type="button"
                disabled={filter.page <= 1}
                onClick={() => applyFilterPatch({ page: Math.max(1, filter.page - 1) })}
                className="btn-ghost px-3 py-1.5 disabled:opacity-40"
              >
                ← Prev
              </button>
              <span className="text-[var(--on-surface-variant)]">
                Page {filter.page} of {Math.ceil(meta.totalHits / filter.perPage).toLocaleString()}
              </span>
              <button
                type="button"
                disabled={filter.page * filter.perPage >= meta.totalHits}
                onClick={() => applyFilterPatch({ page: filter.page + 1 })}
                className="btn-ghost px-3 py-1.5 disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom-Sheet Filter Drawer */}
      {mobileFiltersOpen && (
        <div className="wi-dialog-backdrop fixed inset-0 z-50 flex flex-col justify-end lg:hidden" onClick={() => setMobileFiltersOpen(false)}>
          <div
            className="flex max-h-[86vh] flex-col rounded-t-[16px] border-t border-[var(--outline-variant)] bg-[var(--surface-low)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--outline-variant)] px-4 py-3">
              <span className="font-display text-lg text-[var(--on-surface)]">Filter Workbench</span>
              <button type="button" onClick={() => setMobileFiltersOpen(false)} aria-label="Close filters" className="btn-ghost p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              <FilterWorkbench filter={filter} facets={facets} onChange={applyFilterPatch} onReset={handleClear} />
            </div>
            <div className="border-t border-[var(--outline-variant)] bg-[var(--surface-low)] p-4 pb-6">
              <button type="button" onClick={() => setMobileFiltersOpen(false)} className="btn-primary w-full py-2.5 text-xs">
                Show {meta.totalHits.toLocaleString()} results
              </button>
            </div>
          </div>
        </div>
      )}

      <ShelfDialog
        open={saveShelfOpen}
        mode="create"
        initialName={activeShelfName ?? ''}
        initialDescription={formatDsl(filter) || 'Custom WatchIndex filter'}
        onClose={() => setSaveShelfOpen(false)}
        onSubmit={async ({ name, description }) => {
          const res = await api.createSavedFilter({
            name,
            description,
            queryAst: filter,
            isPinned: true,
          });
          setActiveShelfName(name);
          const sp = new URLSearchParams();
          sp.set('shelf', res.filterId);
          setSearchParams(sp, { replace: true });
          notify(`Saved Smart Shelf "${name}"`);
        }}
      />
    </div>
  );
};
