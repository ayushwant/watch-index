import React, { useCallback, useEffect, useState } from 'react';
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
import { FilterWorkbench } from '../components/FilterWorkbench';
import { TitleCard } from '../components/TitleCard';

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'weighted', label: 'Bayesian Weighted' },
  { value: 'imdb', label: 'IMDb Rating' },
  { value: 'votes', label: 'IMDb Votes' },
  { value: 'gem', label: 'Hidden Gem Score' },
  { value: 'rt', label: 'Rotten Tomatoes' },
  { value: 'anilist', label: 'AniList Score' },
  { value: 'year_desc', label: 'Newest First' },
  { value: 'year_asc', label: 'Oldest First' },
  { value: 'runtime_asc', label: 'Shortest Runtime' },
  { value: 'binge_asc', label: 'Shortest Binge' },
  { value: 'roi', label: 'Box-Office ROI' },
  { value: 'title', label: 'Title A–Z' },
];

export const ExplorerPage: React.FC = () => {
  const { country, compareIds, toggleCompare, archivalPlatesOnly, setArchivalPlatesOnly, notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [filter, setFilter] = useState<FilterAST>(() => {
    const rawQ = searchParams.get('q') ?? '';
    const parsed = parseDsl(rawQ, {
      ...DEFAULT_FILTER,
      country,
      sort: (searchParams.get('sort') as SortKey) || 'weighted',
    });
    return parsed;
  });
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
  const [meta, setMeta] = useState({ totalHits: 0, searchMs: 0, snapshotVersion: '' });
  const [loading, setLoading] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Sync country switches from header popover
  useEffect(() => {
    setFilter((prev) => (prev.country === country ? prev : { ...prev, country }));
  }, [country]);

  // Keep view preference saved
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
      const sp = new URLSearchParams();
      if (dsl) sp.set('q', dsl);
      if (next.sort !== 'weighted') sp.set('sort', next.sort);
      setSearchParams(sp, { replace: true });
    },
    [filter, setSearchParams],
  );

  const executeSearch = useCallback(async (activeFilter: FilterAST) => {
    setLoading(true);
    try {
      const res = await api.search({ filter: activeFilter });
      setHits(res.hits);
      setFacets(res.facets);
      setMeta({
        totalHits: res.meta.totalHits,
        searchMs: res.meta.searchMs,
        snapshotVersion: res.meta.snapshotVersion,
      });
    } catch {
      notify('Search request failed. Is the local API running?');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void executeSearch(filter);
  }, [filter, executeSearch]);

  const handleDslSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseDsl(dslDraft, {
      ...DEFAULT_FILTER,
      country,
      sort: filter.sort,
    });
    setHistory((h) => [...h.slice(-9), filter]);
    setFilter(parsed);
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
    const sp = new URLSearchParams();
    if (dsl) sp.set('q', dsl);
    setSearchParams(sp, { replace: true });
  };

  const handleClear = () => {
    setHistory((h) => [...h.slice(-9), filter]);
    const clean = { ...DEFAULT_FILTER, country };
    setFilter(clean);
    setDslDraft('');
    setSearchParams({}, { replace: true });
  };

  const handleSaveShelf = async () => {
    const name = window.prompt('Name this Smart Shelf (live query):', dslDraft || 'My Screening Shelf');
    if (!name?.trim()) return;
    try {
      await api.createSavedFilter({
        name: name.trim(),
        description: formatDsl(filter) || 'Custom WatchIndex filter',
        queryAst: filter,
        isPinned: true,
      });
      notify(`Saved Smart Shelf "${name.trim()}"`);
    } catch {
      notify('Could not save Smart Shelf.');
    }
  };

  const handleSurprise = async () => {
    try {
      const res = await api.random(filter);
      if (res.hit) {
        notify(`Picked "${res.hit.title}" from ${meta.totalHits} matches`);
      } else {
        notify('No titles match the current filters.');
      }
    } catch {
      notify('Random pick failed.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top 2-way synced Power Query DSL Bar */}
      <div className="panel p-3 md:p-4">
        <form onSubmit={handleDslSubmit} className="flex flex-col gap-2 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--primary-text)]" />
            <input
              type="text"
              value={dslDraft}
              onChange={(e) => setDslDraft(e.target.value)}
              placeholder='kind:movie genre:comedy,rom-com max:100 lang:en  (or imdb>=8.0 dir:"Wong Kar-wai" adult:true)'
              className="wi-input w-full py-2 pl-9 pr-3 font-mono-num text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="submit" className="btn-primary px-3.5 py-2 text-xs">Apply DSL</button>
            <button type="button" onClick={handleUndo} disabled={!history.length} className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs disabled:opacity-40">
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button type="button" onClick={handleClear} className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Clear
            </button>
            <button type="button" onClick={() => void handleSaveShelf()} className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs">
              <BookmarkPlus className="h-3.5 w-3.5" /> Save Shelf
            </button>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="btn-ghost inline-flex items-center gap-1 px-2.5 py-2 text-xs lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
            </button>
          </div>
        </form>

        {/* Quick 4-facet strip */}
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
              className={`chip font-mono-num ${filter.maxRuntime === 100 ? 'chip-active' : ''}`}
            >
              ≤ 100m
            </button>
            <button
              type="button"
              onClick={() => applyFilterPatch({ minImdb: filter.minImdb === 8 ? null : 8, page: 1 })}
              className={`chip font-mono-num ${filter.minImdb === 8 ? 'chip-active' : ''}`}
            >
              IMDb ≥ 8.0
            </button>
            <button
              type="button"
              onClick={() => applyFilterPatch({ unwatchedByAll: !filter.unwatchedByAll, page: 1 })}
              className={`chip ${filter.unwatchedByAll ? 'chip-active' : ''}`}
            >
              Unwatched by all
            </button>
            {filter.includeAdult && (
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--warning)] bg-[var(--surface-dim)] px-2 py-0.5 font-mono-num text-[10px] text-[var(--warning)]">
                <ShieldAlert className="h-3 w-3" /> isAdult=1 ON
              </span>
            )}
          </div>

          <div className="font-mono-num text-[11px] text-[var(--on-surface-variant)]">
            <strong className="text-[var(--on-surface)]">{meta.totalHits.toLocaleString()}</strong> hits ·{' '}
            <span>{meta.searchMs} ms</span>
          </div>
        </div>
      </div>

      {/* Main Split: Sidebar Workbench + Results */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_minmax(0,1fr)]">
        {/* Desktop Facet Workbench */}
        <aside className="hidden lg:block">
          <div className="panel sticky top-[72px] max-h-[calc(100vh-92px)] overflow-y-auto p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--primary-text)]">
                Filter Workbench
              </span>
              <span className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">{country}</span>
            </div>
            <FilterWorkbench filter={filter} facets={facets} onChange={applyFilterPatch} />
          </div>
        </aside>

        {/* Results Canvas */}
        <div className="min-w-0 space-y-4">
          {/* Toolbar: Sort, View Switcher (Poster/Compact/Table), Inline Compare, Surprise */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--outline-variant)] pb-3">
            <div className="flex items-center gap-2">
              <select
                aria-label="Sort results"
                value={filter.sort}
                onChange={(e) => applyFilterPatch({ sort: e.target.value as SortKey, page: 1 })}
                className="wi-input px-2.5 py-1.5 font-mono-num text-xs"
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
                  className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 py-1.5 font-mono-num text-xs text-[var(--primary-text)]"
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
                  notify(next ? 'Archival Plates Only (zero external images)' : 'Poster Images enabled');
                }}
                aria-pressed={!archivalPlatesOnly}
                title={archivalPlatesOnly ? 'Turn on TMDB/AniList poster images' : 'Switch to zero-network Archival Plates'}
                className={`btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono-num text-[10px] uppercase ${
                  !archivalPlatesOnly ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]' : ''
                }`}
              >
                {archivalPlatesOnly ? <ImageOff className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{archivalPlatesOnly ? 'Plates Only' : 'Images On'}</span>
              </button>

              <div className="inline-flex rounded-[3px] border border-[var(--outline-variant)] bg-[var(--surface-dim)] p-0.5" role="group" aria-label="View mode">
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
                  className={`inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1 font-mono-num text-[10px] uppercase ${
                    view === m.id ? 'bg-[var(--primary)] font-semibold text-[var(--on-primary)]' : 'text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                  }`}
                >
                  <m.icon className="h-3 w-3" />
                  <span className="hidden sm:inline">{m.label}</span>
                </button>
              ))}
              </div>
            </div>
          </div>

          {/* Empty state */}
          {!loading && hits.length === 0 && (
            <div className="panel p-10 text-center">
              <p className="font-display text-3xl text-[var(--on-surface)]">No titles match these facets.</p>
              <p className="mt-2 text-xs text-[var(--on-surface-variant)]">
                Try loosening IMDb score, runtime cap, or clearing excluded tags.
              </p>
              <button type="button" onClick={handleClear} className="btn-primary mt-4 px-4 py-2 text-xs">
                Reset All Filters
              </button>
            </div>
          )}

          {/* Loading placeholder */}
          {loading && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-[2px] border border-[var(--outline-variant)] bg-[var(--surface-low)]" />
              ))}
            </div>
          )}

          {/* Poster View */}
          {!loading && hits.length > 0 && view === 'poster' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
              {hits.map((t) => (
                <TitleCard key={t.uid} title={t} variant="poster" onUpdated={() => void executeSearch(filter)} />
              ))}
            </div>
          )}

          {/* Compact View */}
          {!loading && hits.length > 0 && view === 'compact' && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {hits.map((t) => (
                <TitleCard key={t.uid} title={t} variant="compact" onUpdated={() => void executeSearch(filter)} />
              ))}
            </div>
          )}

          {/* Dense Archival Table View */}
          {!loading && hits.length > 0 && view === 'table' && (
            <div className="overflow-x-auto rounded-[3px] border border-[var(--outline-variant)]">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead className="border-b border-[var(--outline-variant)] bg-[var(--surface-dim)] font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--on-surface-variant)]">
                  <tr>
                    <th className="px-3 py-2.5">Title</th>
                    <th className="px-2 py-2.5">Type</th>
                    <th className="px-2 py-2.5 text-right">Year</th>
                    <th className="px-2 py-2.5 text-right">Len</th>
                    <th className="px-2 py-2.5 text-right">IMDb</th>
                    <th className="px-2 py-2.5 text-right">Votes</th>
                    <th className="px-2 py-2.5 text-right">RT</th>
                    <th className="px-2 py-2.5 text-right">Gem</th>
                    <th className="px-2 py-2.5">Lang / Cert</th>
                    <th className="px-2 py-2.5">Genres</th>
                    <th className="px-2 py-2.5">{country} Stream</th>
                    <th className="px-2 py-2.5 text-right">Cmp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--outline-variant)] bg-[var(--surface-low)]">
                  {hits.map((t) => {
                    const inCmp = compareIds.includes(t.uid);
                    return (
                      <tr key={t.uid} className="transition-colors hover:bg-[var(--surface-container)]">
                        <td className="px-3 py-2">
                          <Link to={`/title/${t.uid}`} className="font-medium text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                            {t.title}
                          </Link>
                          {t.isAdult && (
                            <span className="ml-1.5 rounded-[2px] bg-[var(--error)] px-1 py-0.5 font-mono-num text-[9px] text-black">
                              isAdult=1
                            </span>
                          )}
                          <div className="truncate text-[10px] text-[var(--on-surface-variant)]">
                            {t.leadCredits.slice(0, 2).join(', ')}
                          </div>
                        </td>
                        <td className="px-2 py-2 font-mono-num text-[10px] uppercase text-[var(--on-surface-variant)]">
                          {t.categoryTags.includes('anime') ? 'anime' : t.kind}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num">{t.releaseYear ?? '—'}</td>
                        <td className="px-2 py-2 text-right font-mono-num text-[11px]">
                          {formatRuntimeLabel(t.runtimeMin, t.episodeCount, t.totalBingeMin)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num font-semibold text-[var(--primary-text)]">
                          {t.imdbRating?.toFixed(1) ?? '—'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num text-[10px] text-[var(--on-surface-variant)]">
                          {t.imdbVotes >= 1000 ? `${Math.round(t.imdbVotes / 1000)}k` : t.imdbVotes}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num">{t.rtScore ? `${t.rtScore}%` : '—'}</td>
                        <td className="px-2 py-2 text-right font-mono-num">{t.hiddenGemScore ?? '—'}</td>
                        <td className="px-2 py-2 font-mono-num text-[10px] uppercase">
                          {t.originalLanguage ?? '—'}{t.cert ? ` · ${t.cert}` : ''}
                        </td>
                        <td className="max-w-[160px] truncate px-2 py-2 text-[11px] text-[var(--on-surface-variant)]">
                          {t.genres.slice(0, 2).join(', ')}
                        </td>
                        <td className="px-2 py-2 font-mono-num text-[10px] text-[var(--primary-text)]">
                          {t.providers[0]?.name ?? '—'}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => toggleCompare(t.uid)}
                            className={`rounded-[2px] border px-1.5 py-1 ${inCmp ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]' : 'border-[var(--outline-variant)] text-[var(--on-surface-variant)]'}`}
                          >
                            <Scale className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {meta.totalHits > filter.perPage && (
            <div className="flex items-center justify-between border-t border-[var(--outline-variant)] pt-3 font-mono-num text-xs">
              <button
                type="button"
                disabled={filter.page <= 1}
                onClick={() => applyFilterPatch({ page: Math.max(1, filter.page - 1) })}
                className="btn-ghost px-3 py-1.5 disabled:opacity-40"
              >
                ← Prev
              </button>
              <span className="text-[var(--on-surface-variant)]">
                Page {filter.page} of {Math.ceil(meta.totalHits / filter.perPage)}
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
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/70 lg:hidden">
          <div className="max-h-[85vh] overflow-y-auto rounded-t-[6px] border-t border-[var(--outline)] bg-[var(--surface-low)] p-4 pb-8">
            <div className="mb-3 flex items-center justify-between border-b border-[var(--outline-variant)] pb-2">
              <span className="font-display text-2xl">Filter Workbench</span>
              <button type="button" onClick={() => setMobileFiltersOpen(false)} className="btn-ghost p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <FilterWorkbench filter={filter} facets={facets} onChange={applyFilterPatch} />
            <div className="mt-4">
              <button type="button" onClick={() => setMobileFiltersOpen(false)} className="btn-primary w-full py-2.5 text-xs">
                Show {meta.totalHits} Results
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
