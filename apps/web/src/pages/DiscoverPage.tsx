import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark, Dice5, Play, Scale, Search, Sparkles } from 'lucide-react';
import { formatRuntimeLabel, type TitleCardSummary, type TitleSummary } from '@watchindex/shared';
import { api, type SavedShelf } from '../lib/api';
import { useApp } from '../theme';
import { PosterArt } from '../components/PosterArt';
import { TitleCard } from '../components/TitleCard';
import { ShelfDialog } from '../components/ShelfDialog';

const MOOD_PRESETS = [
  { label: 'EN Comedies ≤ 100m', dsl: 'kind:movie genre:comedy,rom-com max:100 lang:en' },
  { label: 'Top Anime (Spoiler-Safe)', dsl: 'kind:anime imdb>=8.0' },
  { label: 'Slow Burn · Late Night', dsl: 'sub:"Slow Burn" imdb>=7.4' },
  { label: 'Indian Cinema', dsl: 'cat:bollywood_indian' },
  { label: 'Hidden Gems · Unwatched', dsl: 'gem:true status:unwatched' },
  { label: 'Black & White Classics', dsl: 'bw:true' },
];

export const DiscoverPage: React.FC = () => {
  const { country, compareIds, notify } = useApp();
  const navigate = useNavigate();

  const [queryInput, setQueryInput] = useState('');
  const [featured, setFeatured] = useState<TitleSummary | null>(null);
  const [tightFeatures, setTightFeatures] = useState<TitleCardSummary[]>([]);
  const [animeRail, setAnimeRail] = useState<TitleCardSummary[]>([]);
  const [gemsRail, setGemsRail] = useState<TitleCardSummary[]>([]);
  const [compareTitles, setCompareTitles] = useState<TitleSummary[]>([]);
  const [shelves, setShelves] = useState<SavedShelf[]>([]);
  const [totalIndexed, setTotalIndexed] = useState(0);
  const [managingShelves, setManagingShelves] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [renamingShelf, setRenamingShelf] = useState<SavedShelf | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadController = useRef<AbortController | null>(null);
  const loadedCountry = useRef(country);

  const loadShelves = async () => {
    try {
      const shelfRes = await api.getSavedFilters();
      setShelves(shelfRes.savedFilters);
    } catch {
      // ignore transient error on background shelf refresh
    }
  };

  const load = useCallback(() => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const { signal } = controller;
    if (loadedCountry.current !== country) {
      loadedCountry.current = country;
      setFeatured(null);
      setTightFeatures([]);
      setAnimeRail([]);
      setGemsRail([]);
    }
    setLoadError(null);
    const showSection = <T,>(request: Promise<T>, show: (data: T) => void) => {
      void request.then((data) => {
        if (!signal.aborted) show(data);
      }).catch(() => {
        if (!signal.aborted) setLoadError('Some homepage sections could not load. Click retry to refresh them.');
      });
    };

    showSection(api.search({ filter: { country, sort: 'weighted', perPage: 6 }, includeFacets: false }, { signal }), ({ meta, hits }) => {
      setTotalIndexed(meta.totalHits);
      setFeatured(hits.find((hit) => hit.uid === 1001) ?? hits[0] ?? null);
    });
    const loadRail = (dsl: string, show: (hits: TitleCardSummary[]) => void) => {
      showSection(api.searchCards(dsl, country, signal), ({ hits }) => show(hits));
    };
    loadRail('kind:movie max:100', setTightFeatures);
    loadRail('kind:anime', setAnimeRail);
    loadRail('gem:true votes>=10000', setGemsRail);
    showSection(api.getSavedFilters(signal), ({ savedFilters }) => setShelves(savedFilters));
  }, [country]);

  useEffect(() => {
    load();
    return () => loadController.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!compareIds.length) {
      setCompareTitles([]);
      return;
    }
    const controller = new AbortController();
    setCompareTitles([]);
    Promise.all(compareIds.map((id) => api.getTitle(id, country, controller.signal).catch(() => null))).then((items) => {
      if (!controller.signal.aborted) setCompareTitles(items.filter((item) => item !== null));
    });
    return () => controller.abort();
  }, [compareIds, country]);

  const handleSurprise = async () => {
    try {
      const res = await api.random({ country });
      if (res.hit) {
        notify(`Picked "${res.hit.title}"`);
        navigate(`/title/${res.hit.uid}`);
      }
    } catch {
      notify('Could not draw a random title.');
    }
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryInput.trim();
    navigate(q ? `/explore?q=${encodeURIComponent(q)}` : '/explore');
  };

  const handleRemoveShelf = async (filterId: string) => {
    try {
      await api.deleteSavedFilter(filterId);
      setConfirmRemoveId(null);
      notify('Removed Smart Shelf.');
      await loadShelves();
    } catch {
      notify('Could not remove shelf.');
    }
  };

  return (
    <div className="space-y-9">
      {loadError && (
        <div
          role="alert"
          className="panel flex flex-wrap items-center justify-between gap-3 border-[var(--error-border)] bg-[var(--error-soft)] px-4 py-3 text-xs text-[var(--error)]"
        >
          <span className="font-medium">{loadError}</span>
          <button type="button" onClick={() => void load()} className="btn-ghost px-3 py-1.5 text-xs font-semibold text-[var(--on-surface)]">
            Retry
          </button>
        </div>
      )}

      {/* 7:5 Catalog Hero */}
      <section className="grid grid-cols-1 gap-6 border-b border-[var(--outline-variant)] pb-8 lg:grid-cols-12">
        <div className="surface-backing flex flex-col justify-between lg:col-span-7">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--primary-text)]">
              <span>Personal Index</span>
              <span className="text-[var(--outline)]">·</span>
              <span className="tabular-nums">{totalIndexed ? totalIndexed.toLocaleString() : '—'} titles</span>
              <span className="text-[var(--outline)]">·</span>
              <span>Region {country}</span>
            </div>

            <h1 className="font-display text-4xl leading-[1.08] tracking-tight text-[var(--on-surface)] sm:text-5xl">
              Decide what to watch
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--on-surface-variant)]">
              Filter films, series, miniseries, anime, and arthouse classics by IMDb score, runtime, pacing, crew collaborations, spoiler-safe tags, and streaming availability in {country}.
            </p>

            {/* Primary Search / DSL Bar */}
            <form onSubmit={submitSearch} className="mt-5 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface-variant)]" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Try: kind:movie genre:comedy,rom-com max:100 lang:en"
                  className="wi-input w-full py-2.5 pl-9 pr-3 text-xs"
                />
              </div>
              <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs">
                <span>Search Index</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleSurprise()}
                className="btn-ghost inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs"
              >
                <Dice5 className="h-3.5 w-3.5" />
                <span>Surprise Me</span>
              </button>
            </form>
          </div>

          {/* Pick for tonight mood presets */}
          <div className="mt-6">
            <div className="mb-2 text-xs font-semibold text-[var(--on-surface-variant)]">
              Pick for tonight
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_PRESETS.map((m) => (
                <Link
                  key={m.label}
                  to={`/explore?q=${encodeURIComponent(m.dsl)}`}
                  className="chip"
                >
                  {m.label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Featured Card (5 cols) */}
        <div className="lg:col-span-5">
          {featured && (
            <Link
              to={`/title/${featured.uid}`}
              className="group panel block p-3.5 transition-colors hover:border-[var(--primary-border)]"
            >
              <PosterArt title={featured} variant="backdrop" />
              <div className="mt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[var(--primary-text)]">
                    Featured pick
                  </div>
                  <h2 className="font-display mt-0.5 text-xl leading-tight text-[var(--on-surface)] group-hover:text-[var(--primary-text)]">
                    {featured.title}
                  </h2>
                  <p className="mt-1 text-xs tabular-nums text-[var(--on-surface-variant)]">
                    {featured.releaseYear} · {formatRuntimeLabel(featured.runtimeMin, featured.episodeCount, featured.totalBingeMin)} · {featured.genres.slice(0, 2).join(', ')}
                    {featured.providers[0] ? ` · ${featured.providers[0].name}` : ''}
                  </p>
                </div>
                <div className="shrink-0 rounded-[8px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-2.5 py-1.5 text-center tabular-nums">
                  <div className="text-sm font-bold text-[var(--primary-text)]">
                    {featured.imdbRating?.toFixed(1) ?? '—'}
                  </div>
                  <div className="text-[10px] font-medium text-[var(--on-surface-variant)]">IMDb</div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[var(--outline-variant)] pt-2.5 text-xs text-[var(--on-surface-variant)]">
                <span className="truncate">{featured.leadCredits.slice(0, 2).join(' · ')}</span>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--primary-text)]">
                  <Play className="h-3 w-3" /> Open details
                </span>
              </div>
            </Link>
          )}
        </div>
      </section>

      {/* My Smart Shelves (always shown cleanly in its spot) */}
      <section aria-labelledby="smart-shelf-heading">
        <div className="surface-backing mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="smart-shelf-heading" className="font-display text-2xl text-[var(--on-surface)]">
              My Smart Shelves
            </h2>
            <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
              Saved filters for searches you come back to.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {shelves.length > 0 && (
              <button
                type="button"
                aria-pressed={managingShelves}
                onClick={() => {
                  setManagingShelves((v) => !v);
                  setConfirmRemoveId(null);
                }}
                className="btn-ghost px-3 py-1.5 text-xs"
              >
                {managingShelves ? 'Done' : 'Manage shelves'}
              </button>
            )}
            <Link to="/explore" className="btn-ghost px-3 py-1.5 text-xs">
              New shelf in Explorer →
            </Link>
          </div>
        </div>

        {shelves.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {shelves.slice(0, 6).map((sh) => (
              <article key={sh.filterId} className="panel flex flex-col gap-2.5 p-4">
                <div className="flex items-center gap-2">
                  <Bookmark aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--primary-text)]" />
                  <Link
                    to={`/explore?shelf=${encodeURIComponent(sh.filterId)}`}
                    className="font-display truncate text-[17px] text-[var(--on-surface)] hover:text-[var(--primary-text)] hover:underline"
                  >
                    {sh.name}
                  </Link>
                </div>
                {sh.description && (
                  <p className="line-clamp-2 text-xs text-[var(--on-surface-variant)]">{sh.description}</p>
                )}
                <div className="mt-auto flex min-h-6 items-center justify-between gap-2 border-t border-[var(--outline-variant)] pt-2.5">
                  <span className="text-xs tabular-nums text-[var(--on-surface-variant)]">
                    {sh.count.toLocaleString()} matching {sh.count === 1 ? 'title' : 'titles'}
                  </span>
                  {managingShelves ? (
                    <div className="flex items-center gap-2.5 text-xs font-medium">
                      {confirmRemoveId === sh.filterId ? (
                        <>
                          <button
                            type="button"
                            className="text-[var(--error)] hover:underline"
                            onClick={() => void handleRemoveShelf(sh.filterId)}
                          >
                            Confirm remove
                          </button>
                          <button
                            type="button"
                            className="text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]"
                            onClick={() => setConfirmRemoveId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="text-[var(--primary-text)] hover:underline"
                            onClick={() => setRenamingShelf(sh)}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            className="text-[var(--error)] hover:underline"
                            onClick={() => setConfirmRemoveId(sh.filterId)}
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <Link
                      to={`/explore?shelf=${encodeURIComponent(sh.filterId)}`}
                      aria-label={`Open ${sh.name}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary-text)] hover:underline"
                    >
                      Open →
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-xs text-[var(--on-surface-variant)]">
              No saved shelves yet. Set your favorite filters in Explorer and click <strong className="text-[var(--on-surface)]">Save Shelf</strong>.
            </p>
            <Link to="/explore" className="btn-primary px-3.5 py-2 text-xs">
              Open Explorer
            </Link>
          </div>
        )}
      </section>

      {/* Active Compare Shortlist (personal) */}
      {compareTitles.length > 0 && (
        <section className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[var(--primary-text)]" />
              <h2 className="font-display text-xl">Active Compare Shortlist</h2>
            </div>
            <Link to="/compare" className="btn-primary px-3 py-1.5 text-xs">
              Compare ({compareTitles.length}) →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {compareTitles.map((t) => (
              <TitleCard key={t.uid} title={t} variant="compact" />
            ))}
          </div>
        </section>
      )}

      {/* Rail 1: Tight Features Under 100m */}
      <section>
        <div className="surface-backing mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl text-[var(--on-surface)]">Tight Features Under 100m</h2>
            <p className="text-xs text-[var(--on-surface-variant)]">Weeknight films that respect your bedtime</p>
          </div>
          <Link to="/explore?q=kind:movie%20max:100" className="shrink-0 text-xs font-semibold text-[var(--primary-text)] hover:underline">
            View all →
          </Link>
        </div>
        <div className="rail-fade no-scrollbar flex gap-4 overflow-x-auto pb-2">
          {tightFeatures.map((t) => (
            <div key={t.uid} className="w-[162px] shrink-0 sm:w-[192px]">
              <TitleCard title={t} variant="poster" onUpdated={() => void load()} />
            </div>
          ))}
        </div>
      </section>

      {/* Rail 2: High-Signal Hidden Gems */}
      <section>
        <div className="surface-backing mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--primary-text)]" />
            <h2 className="font-display text-2xl text-[var(--on-surface)]">High-Signal Hidden Gems</h2>
          </div>
          <Link to="/explore?q=gem:true%20votes%3E%3D10000" className="shrink-0 text-xs font-semibold text-[var(--primary-text)] hover:underline">
            Explore gems →
          </Link>
        </div>
        <div className="rail-fade no-scrollbar flex gap-4 overflow-x-auto pb-2">
          {gemsRail.map((t) => (
            <div key={t.uid} className="w-[162px] shrink-0 sm:w-[192px]">
              <TitleCard title={t} variant="poster" onUpdated={() => void load()} />
            </div>
          ))}
        </div>
      </section>

      {/* Rail 3: Anime & Multi-Cour Editions */}
      <section>
        <div className="surface-backing mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl text-[var(--on-surface)]">Anime & Multi-Cour Editions</h2>
            <p className="text-xs text-[var(--on-surface-variant)]">AniList weighted tags · spoiler blur active</p>
          </div>
          <Link to="/explore?q=kind:anime" className="shrink-0 text-xs font-semibold text-[var(--primary-text)] hover:underline">
            View anime →
          </Link>
        </div>
        <div className="rail-fade no-scrollbar flex gap-4 overflow-x-auto pb-2">
          {animeRail.map((t) => (
            <div key={t.uid} className="w-[162px] shrink-0 sm:w-[192px]">
              <TitleCard title={t} variant="poster" onUpdated={() => void load()} />
            </div>
          ))}
        </div>
      </section>

      <ShelfDialog
        open={Boolean(renamingShelf)}
        mode="rename"
        initialName={renamingShelf?.name ?? ''}
        initialDescription={renamingShelf?.description ?? ''}
        onClose={() => setRenamingShelf(null)}
        onSubmit={async ({ name, description }) => {
          if (!renamingShelf) return;
          await api.updateSavedFilter(renamingShelf.filterId, { name, description });
          notify(`Renamed shelf to "${name}"`);
          await loadShelves();
        }}
      />
    </div>
  );
};
