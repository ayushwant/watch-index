import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BookmarkPlus,
  Eye,
  EyeOff,
  Heart,
  Layers,
  MapPin,
  Scale,
  Star,
} from 'lucide-react';
import { formatRuntimeLabel, type TitleDetail, type WatchStatus } from '@watchindex/shared';
import { api, type HouseholdList } from '../lib/api';
import { useApp } from '../theme';
import { PosterArt } from '../components/PosterArt';
import { TitleCard } from '../components/TitleCard';

const STATUS_OPTIONS: Array<{ value: WatchStatus; label: string }> = [
  { value: 'plan', label: 'Plan to Watch' },
  { value: 'watching', label: 'Watching' },
  { value: 'watched', label: 'Watched' },
  { value: 'dropped', label: 'Dropped' },
];

export const TitleDetailPage: React.FC = () => {
  const { uid } = useParams();
  const { country, compareIds, toggleCompare, notify } = useApp();

  const [detail, setDetail] = useState<TitleDetail | null>(null);
  const [lists, setLists] = useState<HouseholdList[]>([]);
  const [loading, setLoading] = useState(true);
  const [revealSpoilers, setRevealSpoilers] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [ratingDraft, setRatingDraft] = useState('');
  const [epDraft, setEpDraft] = useState('');

  const load = async () => {
    const id = Number(uid);
    if (!Number.isInteger(id) || id <= 0) return;
    setLoading(true);
    try {
      const [d, l] = await Promise.all([api.getTitle(id, country), api.getLists()]);
      setDetail(d);
      setLists(l.lists);
      setNoteDraft(d.me.note ?? '');
      setRatingDraft(d.me.rating !== null ? String(d.me.rating) : '');
      setEpDraft(d.me.progressEp !== null ? String(d.me.progressEp) : '');
    } catch {
      setDetail(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [uid, country]);

  const updateState = async (patch: Parameters<typeof api.patchTitleState>[1], msg: string) => {
    if (!detail) return;
    try {
      await api.patchTitleState(detail.uid, patch);
      notify(msg);
      await load();
    } catch {
      notify('Could not save update.');
    }
  };

  const addToList = async (listId: string, listName: string) => {
    if (!detail) return;
    try {
      await api.addToList(listId, detail.uid);
      notify(`Added to "${listName}"`);
    } catch {
      notify('Could not add to list.');
    }
  };

  if (loading) {
    return <div className="panel h-96 animate-pulse" />;
  }
  if (!detail) {
    return (
      <div className="panel p-8 text-center">
        <p className="font-display text-3xl">Title not found.</p>
        <Link to="/explore" className="btn-primary mt-4 inline-flex px-4 py-2 text-xs">Back to Explorer</Link>
      </div>
    );
  }

  const isAnime = detail.categoryTags.includes('anime') || detail.animeCours.length > 0;
  const inCompare = compareIds.includes(detail.uid);
  const regionProviders = detail.allProviders[country] ?? [];
  const runtimeLabel = formatRuntimeLabel(detail.runtimeMin, detail.episodeCount, detail.totalBingeMin);

  return (
    <div className="space-y-8 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/explore" className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wide text-[var(--on-surface-variant)] hover:text-[var(--primary-text)]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Explorer
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {isAnime && (
            <span className="rounded-[2px] border border-[var(--primary)] bg-[var(--primary-soft)] px-2 py-0.5 font-mono-num text-[10px] uppercase text-[var(--primary-text)]">
              Anime Edition · Cour Ledger
            </span>
          )}
          {detail.isAdult && (
            <span className="rounded-[2px] bg-[var(--error)] px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase text-black">
              isAdult = 1 Metadata Entry
            </span>
          )}
          <button type="button" onClick={() => toggleCompare(detail.uid)} className={`btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs ${inCompare ? 'border-[var(--primary)] text-[var(--primary-text)]' : ''}`}>
            <Scale className="h-3.5 w-3.5" /> {inCompare ? 'In Compare' : 'Compare'}
          </button>
        </div>
      </div>

      {/* Hero Split */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-3">
          <PosterArt title={detail} variant="poster" />
          {/* External IDs ledger */}
          <div className="panel space-y-1 p-3 font-mono-num text-[10px] text-[var(--on-surface-variant)]">
            <div className="flex justify-between"><span>IMDb</span><span className="text-[var(--on-surface)]">{detail.imdbId ?? '—'}</span></div>
            <div className="flex justify-between"><span>TMDB</span><span className="text-[var(--on-surface)]">{detail.tmdbId ?? '—'}</span></div>
            {detail.anilistId && <div className="flex justify-between"><span>AniList</span><span className="text-[var(--on-surface)]">{detail.anilistId}</span></div>}
            {detail.malId && <div className="flex justify-between"><span>MAL</span><span className="text-[var(--on-surface)]">{detail.malId}</span></div>}
            <div className="flex justify-between"><span>Status</span><span className="text-[var(--on-surface)]">{detail.status}</span></div>
          </div>
        </div>

        <div className="space-y-5 min-w-0">
          <div>
            <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--primary-text)]">
              {detail.kind.replace('_', ' ')} · {detail.releaseYear ?? '—'}{detail.endYear && detail.endYear !== detail.releaseYear ? `–${detail.endYear}` : ''} · {runtimeLabel} · {(detail.originalLanguage ?? '—').toUpperCase()} · {detail.allCerts[country] ?? 'Unrated'} ({country})
            </div>
            <h1 className="font-display mt-1 text-4xl leading-tight sm:text-5xl text-[var(--on-surface)]">
              {detail.title}
            </h1>
            {detail.originalTitle && (
              <p className="mt-1 text-sm italic text-[var(--on-surface-variant)]">{detail.originalTitle}</p>
            )}
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--on-surface-variant)]">
              {detail.synopsis || 'No synopsis recorded yet.'}
            </p>
          </div>

          {/* Multi-source ratings ledger */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'IMDb', value: detail.imdbRating ? detail.imdbRating.toFixed(1) : '—', sub: `${(detail.imdbVotes / 1000).toFixed(0)}k votes` },
              { label: 'Weighted', value: detail.weightedScore ? detail.weightedScore.toFixed(2) : '—', sub: 'Bayesian' },
              { label: 'TMDB', value: detail.tmdbScore ? detail.tmdbScore.toFixed(1) : '—', sub: '/ 10' },
              { label: isAnime ? 'AniList' : 'Rotten Tom.', value: isAnime ? (detail.anilistScore ? `${detail.anilistScore}%` : '—') : (detail.rtScore ? `${detail.rtScore}%` : '—'), sub: isAnime ? `${detail.anilistFavourites.toLocaleString()} fav` : 'Critics' },
              { label: isAnime ? 'MAL' : 'Metacritic', value: isAnime ? (detail.malScore ? detail.malScore.toFixed(2) : '—') : (detail.metacriticScore ? String(detail.metacriticScore) : '—'), sub: isAnime ? '/ 10' : '/ 100' },
              { label: 'Hidden Gem', value: detail.hiddenGemScore ? String(detail.hiddenGemScore) : '—', sub: 'Index / 100' },
            ].map((stat) => (
              <div key={stat.label} className="panel p-2.5">
                <div className="font-mono-num text-[9px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">{stat.label}</div>
                <div className="mt-0.5 font-mono-num text-xl font-semibold text-[var(--primary-text)]">{stat.value}</div>
                <div className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">{stat.sub}</div>
              </div>
            ))}
          </div>

          {/* Genres, subgenres, pacing & tone meters */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="panel p-3.5">
              <div className="mb-2 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">Genres & Subgenres</div>
              <div className="flex flex-wrap gap-1.5">
                {detail.genres.map((g) => (
                  <Link key={g} to={`/explore?q=${encodeURIComponent(`genre:${g}`)}`} className="chip chip-active">{g}</Link>
                ))}
                {detail.subgenres.map((s) => (
                  <Link key={s} to={`/explore?q=${encodeURIComponent(`sub:"${s}"`)}`} className="chip">{s}</Link>
                ))}
                {detail.demographic && <span className="chip font-mono-num">{detail.demographic}</span>}
                {detail.sourceMaterial && <span className="chip font-mono-num">Source: {detail.sourceMaterial}</span>}
              </div>
            </div>

            <div className="panel space-y-2.5 p-3.5">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">Vibe Spectrum</div>
              <div>
                <div className="mb-1 flex justify-between font-mono-num text-[9px] text-[var(--on-surface-variant)]">
                  <span>Slow Burn</span><span>Pacing · {detail.pacingScore ?? 50}</span><span>Kinetic</span>
                </div>
                <div className="h-1.5 w-full rounded-[1px] bg-[var(--surface-highest)]">
                  <div className="h-full rounded-[1px] bg-[var(--primary)]" style={{ width: `${detail.pacingScore ?? 50}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between font-mono-num text-[9px] text-[var(--on-surface-variant)]">
                  <span>Light / Warm</span><span>Tone · {detail.toneScore ?? 50}</span><span>Dark / Bleak</span>
                </div>
                <div className="h-1.5 w-full rounded-[1px] bg-[var(--surface-highest)]">
                  <div className="h-full rounded-[1px] bg-[var(--primary)]" style={{ width: `${detail.toneScore ?? 50}%` }} />
                </div>
              </div>
            </div>
          </div>

          {/* Availability ({country}) — JustWatch via TMDB attribution */}
          <div className="panel p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">
                Where to Watch · {country} (JustWatch via TMDB)
              </span>
              {detail.collectionId && detail.collectionName && (
                <Link to="/franchises" className="inline-flex items-center gap-1 font-mono-num text-[10px] text-[var(--primary-text)] hover:underline">
                  <Layers className="h-3 w-3" /> {detail.collectionName}
                </Link>
              )}
            </div>
            {regionProviders.length ? (
              <div className="flex flex-wrap gap-2">
                {regionProviders.map((p) => (
                  <span key={`${p.name}-${p.mode}`} className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 py-1 text-xs font-medium text-[var(--primary-text)]">
                    {p.name}
                    <span className="font-mono-num text-[9px] uppercase opacity-75">{p.mode}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--on-surface-variant)]">
                No streaming, rent, or free provider indexed for {country} in this seed snapshot. Switch region in the Theme & Profile popover to inspect US/UK availability.
              </p>
            )}
          </div>

          {/* Household Watch Log & Personal Rating Editor */}
          <div className="panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--primary-text)]">
                Your Household Log
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void updateState({ isFavorite: !detail.me.isFavorite }, detail.me.isFavorite ? 'Removed from favorites' : 'Added to favorites')}
                  className={`chip ${detail.me.isFavorite ? 'chip-active' : ''}`}
                >
                  <Heart className="h-3 w-3" /> Favorite
                </button>
                {lists.length > 0 && (
                  <div className="relative inline-flex items-center gap-1">
                    <BookmarkPlus className="h-3.5 w-3.5 text-[var(--on-surface-variant)]" />
                    <select
                      aria-label="Add to shared list"
                      defaultValue=""
                      onChange={(e) => {
                        const chosen = lists.find((l) => l.listId === e.target.value);
                        if (chosen) void addToList(chosen.listId, chosen.name);
                        e.target.value = '';
                      }}
                      className="wi-input px-2 py-1 text-[11px]"
                    >
                      <option value="">Add to list...</option>
                      {lists.map((l) => (
                        <option key={l.listId} value={l.listId}>{l.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STATUS_OPTIONS.map((st) => (
                <button
                  key={st.value}
                  type="button"
                  onClick={() =>
                    void updateState(
                      { status: detail.me.status === st.value ? null : st.value },
                      detail.me.status === st.value ? 'Cleared watch status' : `Marked ${st.label}`,
                    )
                  }
                  className={`chip ${detail.me.status === st.value ? 'chip-active' : ''}`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[120px_120px_minmax(0,1fr)_auto]">
              <input
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                placeholder="Rating / 10"
                value={ratingDraft}
                onChange={(e) => setRatingDraft(e.target.value)}
                className="wi-input px-2.5 py-1.5 font-mono-num text-xs"
              />
              <input
                type="number"
                min={0}
                max={detail.episodeCount ?? 999}
                placeholder={detail.episodeCount ? `Ep / ${detail.episodeCount}` : 'Ep prog'}
                value={epDraft}
                onChange={(e) => setEpDraft(e.target.value)}
                className="wi-input px-2.5 py-1.5 font-mono-num text-xs"
              />
              <input
                type="text"
                placeholder="Private screening note..."
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                className="wi-input px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  void updateState(
                    {
                      rating: ratingDraft === '' ? null : Number(ratingDraft),
                      progressEp: epDraft === '' ? null : Number(epDraft),
                      note: noteDraft.trim() || null,
                    },
                    'Saved household log',
                  )
                }
                className="btn-primary px-3 py-1.5 text-xs"
              >
                Save
              </button>
            </div>

            {/* Household members status strip */}
            <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--outline-variant)] pt-3 sm:grid-cols-3">
              {detail.household.map((h) => (
                <div key={h.userId} className="rounded-[2px] border border-[var(--outline-variant)] bg-[var(--surface-dim)] p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--on-surface)]">{h.displayName}</span>
                    <span className="font-mono-num text-[10px] text-[var(--primary-text)]">
                      {h.rating !== null ? (
                        <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3" /> {h.rating}</span>
                      ) : (h.status ?? 'unseen')}
                    </span>
                  </div>
                  {h.note && <p className="mt-1 text-[10px] text-[var(--on-surface-variant)] line-clamp-2">{h.note}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Anime Cour & Episode Ledger (when applicable) */}
      {detail.animeCours.length > 0 && (
        <section className="panel p-4">
          <h2 className="font-display mb-3 text-2xl text-[var(--on-surface)]">Cour & Episode Ledger</h2>
          <div className="space-y-3">
            {detail.animeCours.map((cour, i) => (
              <div key={i} className="rounded-[2px] border border-[var(--outline-variant)] bg-[var(--surface-dim)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono-num text-[9px] uppercase tracking-[0.12em] text-[var(--primary-text)]">
                      {cour.format} · {cour.season} {cour.seasonYear}
                    </span>
                    <h3 className="font-display text-xl text-[var(--on-surface)]">{cour.title}</h3>
                  </div>
                  <div className="font-mono-num text-xs text-[var(--on-surface-variant)]">
                    {cour.episodes ?? '—'} episodes · Score {cour.score ?? '—'}
                  </div>
                </div>
                {cour.episodesList && cour.episodesList.length > 0 && (
                  <div className="mt-3 divide-y divide-[var(--outline-variant)] border-t border-[var(--outline-variant)]">
                    {cour.episodesList.map((ep) => (
                      <div key={ep.ep} className="flex items-center justify-between py-1.5 text-xs">
                        <span>
                          <span className="mr-2 font-mono-num text-[var(--primary-text)]">EP {String(ep.ep).padStart(2, '0')}</span>
                          {ep.title}
                        </span>
                        <span className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">{ep.runtimeMin}m</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Weighted & Spoiler-Safe Tags + Credits + Awards / Locations */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="panel p-4">
          <h2 className="font-display mb-3 text-2xl">Cast & Core Crew</h2>
          <div className="divide-y divide-[var(--outline-variant)]">
            {detail.credits.map((cr, idx) => (
              <div key={`${cr.personId}-${cr.role}-${idx}`} className="flex items-center justify-between py-1.5 text-xs">
                <Link to={`/people?id=${cr.personId}`} className="font-medium text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                  {cr.name}
                </Link>
                <span className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">
                  {cr.role.replace('_', ' ')}{cr.characterName ? ` · ${cr.characterName}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-2xl">Weighted Tags</h2>
            {detail.tags.some((t) => t.isSpoiler) && (
              <button
                type="button"
                onClick={() => setRevealSpoilers((v) => !v)}
                className="inline-flex items-center gap-1 font-mono-num text-[10px] text-[var(--primary-text)]"
              >
                {revealSpoilers ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {revealSpoilers ? 'Hide spoilers' : 'Reveal spoilers'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {detail.tags.map((t) => (
              <span
                key={`${t.label}-${t.tagType}`}
                className={`chip font-mono-num ${t.isSpoiler && !revealSpoilers ? 'spoiler-blur cursor-pointer' : ''}`}
                title={t.isSpoiler ? 'Spoiler tag — hover or click Reveal' : t.tagType}
                onClick={() => t.isSpoiler && setRevealSpoilers(true)}
              >
                {t.label}
                {t.rank !== null && <span className="text-[9px] text-[var(--primary-text)]">{t.rank}%</span>}
              </span>
            ))}
          </div>
        </div>

        <div className="panel space-y-4 p-4">
          <div>
            <h2 className="font-display mb-2 text-2xl">Awards & Box Office</h2>
            {detail.awardDetails.length > 0 ? (
              <ul className="space-y-1 text-xs">
                {detail.awardDetails.map((a, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <Award className={`h-3.5 w-3.5 shrink-0 ${a.result === 'winner' ? 'text-[var(--primary-text)]' : 'text-[var(--on-surface-variant)]'}`} />
                    <span>{a.body} {a.year} — {a.category} ({a.result})</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--on-surface-variant)]">No festival honours recorded in snapshot.</p>
            )}
          </div>

          {(detail.budgetUsd || detail.revenueUsd) && (
            <div className="border-t border-[var(--outline-variant)] pt-3 font-mono-num text-[11px] space-y-1">
              {detail.budgetUsd && <div className="flex justify-between"><span className="text-[var(--on-surface-variant)]">Budget</span><span>${(detail.budgetUsd / 1_000_000).toFixed(1)}M</span></div>}
              {detail.revenueUsd && <div className="flex justify-between"><span className="text-[var(--on-surface-variant)]">Revenue</span><span>${(detail.revenueUsd / 1_000_000).toFixed(1)}M</span></div>}
              {detail.roiRatio && <div className="flex justify-between text-[var(--primary-text)]"><span>ROI Multiple</span><span>{detail.roiRatio}×</span></div>}
            </div>
          )}

          {detail.locations.length > 0 && (
            <div className="border-t border-[var(--outline-variant)] pt-3">
              <div className="mb-1.5 font-mono-num text-[10px] uppercase text-[var(--on-surface-variant)]">Locations</div>
              <div className="flex flex-wrap gap-1.5">
                {detail.locations.map((l, i) => (
                  <span key={i} className="chip"><MapPin className="h-3 w-3" /> {l.label} ({l.type})</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Related Titles */}
      {detail.related.length > 0 && (
        <section>
          <h2 className="font-display mb-3 text-2xl">Related & Same-Shelf Titles</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {detail.related.map((r) => (
              <TitleCard key={r.uid} title={r} variant="poster" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
