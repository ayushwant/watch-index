import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark, Dice5, Play, Scale, Search, Sparkles } from 'lucide-react';
import { formatDsl, formatRuntimeLabel, type TitleSummary } from '@watchindex/shared';
import { api, type SavedShelf } from '../lib/api';
import { useApp } from '../theme';
import { PosterArt } from '../components/PosterArt';
import { TitleCard } from '../components/TitleCard';

const MOOD_PRESETS = [
  { label: 'EN Comedies ≤ 100m', dsl: 'kind:movie genre:comedy,rom-com max:100 lang:en' },
  { label: 'Top Anime (Spoiler-Safe)', dsl: 'kind:anime imdb>=8.0' },
  { label: 'Slow Burn · Late Night', dsl: 'sub:"Slow Burn" imdb>=7.4' },
  { label: 'Indian Cinema', dsl: 'cat:bollywood_indian' },
  { label: 'Hidden Gems Unwatched', dsl: 'gem:true unwatched:all' },
  { label: 'Black & White Classics', dsl: 'bw:true' },
];

export const DiscoverPage: React.FC = () => {
  const { country, compareIds, notify } = useApp();
  const navigate = useNavigate();

  const [queryInput, setQueryInput] = useState('');
  const [featured, setFeatured] = useState<TitleSummary | null>(null);
  const [tightFeatures, setTightFeatures] = useState<TitleSummary[]>([]);
  const [animeRail, setAnimeRail] = useState<TitleSummary[]>([]);
  const [gemsRail, setGemsRail] = useState<TitleSummary[]>([]);
  const [compareTitles, setCompareTitles] = useState<TitleSummary[]>([]);
  const [shelves, setShelves] = useState<SavedShelf[]>([]);
  const [totalIndexed, setTotalIndexed] = useState(0);

  const load = async () => {
    try {
      const [topRes, tightRes, animeRes, gemRes, shelfRes] = await Promise.all([
        api.search({ filter: { country, sort: 'weighted', perPage: 6 } }),
        api.search({ dsl: 'kind:movie max:100', filter: { country, sort: 'imdb', perPage: 10 } }),
        api.search({ dsl: 'kind:anime', filter: { country, sort: 'imdb', perPage: 10 } }),
        api.search({ dsl: 'gem:true', filter: { country, sort: 'gem', perPage: 10 } }),
        api.getSavedFilters(),
      ]);
      setTotalIndexed(topRes.meta.totalHits);
      const heroPick = topRes.hits.find((h) => h.uid === 1001) ?? topRes.hits[0] ?? null;
      setFeatured(heroPick);
      setTightFeatures(tightRes.hits);
      setAnimeRail(animeRes.hits);
      setGemsRail(gemRes.hits);
      setShelves(shelfRes.savedFilters);
    } catch {
      // handled silently
    }
  };

  useEffect(() => {
    void load();
  }, [country]);

  useEffect(() => {
    if (!compareIds.length) {
      setCompareTitles([]);
      return;
    }
    Promise.all(compareIds.map((id) => api.getTitle(id, country).catch(() => null))).then((items) => {
      setCompareTitles(items.filter(Boolean) as TitleSummary[]);
    });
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

  return (
    <div className="space-y-10">
      {/* 7:5 Screening Room Editorial Hero */}
      <section className="grid grid-cols-1 gap-6 border-b border-[var(--outline-variant)] pb-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2 font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--primary-text)]">
              <span>Household Index</span>
              <span className="text-[var(--outline)]">·</span>
              <span>{totalIndexed || '—'} Titles</span>
              <span className="text-[var(--outline)]">·</span>
              <span>Region {country}</span>
            </div>
            <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-[var(--on-surface)] sm:text-5xl md:text-6xl">
              Decide what to watch<br />
              <em className="text-[var(--primary-text)]">with surgical precision.</em>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--on-surface-variant)]">
              Filter films, series, miniseries, anime, and arthouse classics by IMDb score, runtime, pacing, crew collaborations, spoiler-safe tags, and streaming availability in {country}.
            </p>

            {/* Primary Power Query Bar */}
            <form onSubmit={submitSearch} className="mt-6 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface-variant)]" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Try: kind:movie genre:comedy,rom-com max:100 lang:en"
                  className="wi-input w-full py-2.5 pl-9 pr-3 font-mono-num text-xs"
                />
              </div>
              <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs">
                <span>Search Index</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleSurprise()}
                className="btn-ghost inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs"
              >
                <Dice5 className="h-3.5 w-3.5" />
                <span>Surprise Me</span>
              </button>
            </form>
          </div>

          {/* Pick for tonight mood chips */}
          <div className="mt-6">
            <div className="mb-2 font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--on-surface-variant)]">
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

        {/* Featured Archival Frame (5 cols) */}
        <div className="lg:col-span-5">
          {featured && (
            <Link
              to={`/title/${featured.uid}`}
              className="group block rounded-[3px] border border-[var(--outline-variant)] bg-[var(--surface-low)] p-3 transition-colors hover:border-[var(--outline)]"
            >
              <PosterArt title={featured} variant="backdrop" />
              <div className="mt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono-num text-[9px] uppercase tracking-[0.14em] text-[var(--primary-text)]">
                    Tonight’s Featured Plate
                  </div>
                  <h2 className="font-display mt-0.5 text-2xl leading-tight text-[var(--on-surface)] group-hover:text-[var(--primary-text)]">
                    {featured.title}
                  </h2>
                  <p className="mt-1 font-mono-num text-[10px] text-[var(--on-surface-variant)]">
                    {featured.releaseYear} · {formatRuntimeLabel(featured.runtimeMin, featured.episodeCount, featured.totalBingeMin)} · {featured.genres.slice(0, 2).join(', ')}
                    {featured.providers[0] ? ` · ${featured.providers[0].name}` : ''}
                  </p>
                </div>
                <div className="shrink-0 rounded-[2px] border border-[var(--primary)] bg-[var(--primary-soft)] px-2 py-1 text-center font-mono-num">
                  <div className="text-sm font-semibold text-[var(--primary-text)]">
                    {featured.imdbRating?.toFixed(1) ?? '—'}
                  </div>
                  <div className="text-[8px] uppercase text-[var(--on-surface-variant)]">IMDb</div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[var(--outline-variant)] pt-2 text-[11px] text-[var(--on-surface-variant)]">
                <span className="truncate">{featured.leadCredits.slice(0, 2).join(' · ')}</span>
                <span className="inline-flex shrink-0 items-center gap-1 font-mono-num text-[10px] text-[var(--primary-text)]">
                  <Play className="h-3 w-3" /> Open dossier
                </span>
              </div>
            </Link>
          )}
        </div>
      </section>

      {/* Household Smart Shelves */}
      {shelves.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-2xl text-[var(--on-surface)]">Household Smart Shelves</h2>
            <Link to="/lists" className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--primary-text)] hover:underline">
              Manage shelves →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {shelves.slice(0, 3).map((sh) => {
              const dsl = formatDsl(sh.queryAst);
              return (
                <Link
                  key={sh.filterId}
                  to={`/explore?q=${encodeURIComponent(dsl)}`}
                  className="panel flex flex-col justify-between p-4 transition-colors hover:border-[var(--primary)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Bookmark className="h-3.5 w-3.5 text-[var(--primary-text)]" />
                      <span className="font-mono-num text-[9px] uppercase text-[var(--on-surface-variant)]">
                        by {sh.ownerName}
                      </span>
                    </div>
                    <h3 className="font-display mt-2 text-xl text-[var(--on-surface)]">{sh.name}</h3>
                    <p className="mt-1 text-xs text-[var(--on-surface-variant)]">{sh.description}</p>
                  </div>
                  <code className="mt-3 block truncate rounded-[2px] border border-[var(--outline-variant)] bg-[var(--surface-dim)] px-2 py-1 font-mono-num text-[10px] text-[var(--primary-text)]">
                    {dsl || 'All titles'}
                  </code>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Compare Shortlist (if any) */}
      {compareTitles.length > 0 && (
        <section className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[var(--primary-text)]" />
              <h2 className="font-display text-2xl">Active Compare Shortlist</h2>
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
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl text-[var(--on-surface)]">Tight Features Under 100m</h2>
            <p className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">Weeknight films that respect your bedtime</p>
          </div>
          <Link to="/explore?q=kind:movie%20max:100" className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--primary-text)] hover:underline">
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

      {/* Rail 2: Hidden Gems */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--primary-text)]" />
            <h2 className="font-display text-2xl text-[var(--on-surface)]">High-Signal Hidden Gems</h2>
          </div>
          <Link to="/explore?q=gem:true" className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--primary-text)] hover:underline">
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

      {/* Rail 3: Anime & Cours */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl text-[var(--on-surface)]">Anime & Multi-Cour Editions</h2>
            <p className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">AniList weighted tags · spoiler blur active</p>
          </div>
          <Link to="/explore?q=kind:anime" className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--primary-text)] hover:underline">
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
    </div>
  );
};
