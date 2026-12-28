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
} from 'lucide-react';
import { formatRuntimeLabel, type TitleDetail, type WatchStatus } from '@watchindex/shared';
import { api, type PersonalList } from '../lib/api';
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
  const [lists, setLists] = useState<PersonalList[]>([]);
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

  if (loading) return <div className="panel h-96 animate-pulse" />;
  if (!detail) {
    return (
      <div className="panel p-8 text-center">
        <p className="font-display text-2xl">Title not found.</p>
        <Link to="/explore" className="btn-primary mt-4 inline-flex px-4 py-2 text-xs">Back to Explorer</Link>
      </div>
    );
  }

  const isAnime = detail.categoryTags.includes('anime') || detail.animeCours.length > 0;
  const inCompare = compareIds.includes(detail.uid);
  const regionProviders = detail.allProviders[country] ?? [];
  const runtimeLabel = formatRuntimeLabel(detail.runtimeMin, detail.episodeCount, detail.totalBingeMin);

  return (
    <div className="space-y-7 animate-enter">
      <div className="surface-backing flex flex-wrap items-center justify-between gap-2">
        <Link to="/explore" className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--on-surface-variant)] hover:text-[var(--primary-text)]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Explorer
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {isAnime && (
            <span className="rounded-[7px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary-text)]">
              Anime · Cour Ledger
            </span>
          )}
          {detail.isAdult && (
            <span className="rounded-[7px] bg-[var(--error)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
              isAdult = 1
            </span>
          )}
          <button
            type="button"
            onClick={() => toggleCompare(detail.uid)}
            className={`btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs ${
              inCompare ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)] font-semibold' : ''
            }`}
          >
            <Scale className="h-3.5 w-3.5" /> {inCompare ? 'In Compare' : 'Compare'}
          </button>
        </div>
      </div>

      {/* Hero Split */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-3">
          <PosterArt title={detail} variant="poster" />
          <div className="panel space-y-1.5 p-3 text-xs tabular-nums text-[var(--on-surface-variant)]">
            <div className="flex justify-between"><span>IMDb</span><span className="font-medium text-[var(--on-surface)]">{detail.imdbId ?? '—'}</span></div>
            <div className="flex justify-between"><span>TMDB</span><span className="font-medium text-[var(--on-surface)]">{detail.tmdbId ?? '—'}</span></div>
            {detail.anilistId && <div className="flex justify-between"><span>AniList</span><span className="font-medium text-[var(--on-surface)]">{detail.anilistId}</span></div>}
            {detail.malId && <div className="flex justify-between"><span>MAL</span><span className="font-medium text-[var(--on-surface)]">{detail.malId}</span></div>}
            <div className="flex justify-between"><span>Status</span><span className="font-medium text-[var(--on-surface)]">{detail.status}</span></div>
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="panel p-5">
            <div className="text-xs font-medium capitalize text-[var(--primary-text)]">
              {detail.kind.replace('_', ' ')} · {detail.releaseYear ?? '—'}{detail.endYear && detail.endYear !== detail.releaseYear ? `–${detail.endYear}` : ''} · {runtimeLabel} · {(detail.originalLanguage ?? '—').toUpperCase()} · {detail.allCerts[country] ?? 'Unrated'} ({country})
            </div>
            <h1 className="font-display mt-1 text-3xl leading-tight text-[var(--on-surface)] sm:text-4xl">
              {detail.title}
            </h1>
            {detail.originalTitle && (
              <p className="mt-1 text-sm text-[var(--on-surface-variant)]">{detail.originalTitle}</p>
            )}
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--on-surface-variant)]">
              {detail.synopsis || 'No synopsis recorded yet.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'IMDb', value: detail.imdbRating ? detail.imdbRating.toFixed(1) : '—', sub: `${(detail.imdbVotes / 1000).toFixed(0)}k votes` },
              { label: 'Weighted', value: detail.weightedScore ? detail.weightedScore.toFixed(2) : '—', sub: 'Bayesian' },
              { label: 'TMDB', value: detail.tmdbScore ? detail.tmdbScore.toFixed(1) : '—', sub: '/ 10' },
              { label: 'Hidden Gem', value: detail.hiddenGemScore ? String(detail.hiddenGemScore) : '—', sub: 'Index / 100' },
              { label: 'Rotten Tom.', value: detail.rtScore !== null ? `${detail.rtScore}%` : '—', sub: detail.rtScore !== null ? 'Critics' : 'Not enriched yet' },
              { label: 'Metacritic', value: detail.metacriticScore !== null ? String(detail.metacriticScore) : '—', sub: detail.metacriticScore !== null ? '/ 100' : 'Not enriched yet' },
              { label: 'AniList', value: detail.anilistScore !== null ? `${detail.anilistScore}%` : '—', sub: detail.anilistScore !== null ? `${detail.anilistFavourites.toLocaleString()} fav` : 'Anime score' },
              { label: 'MAL', value: detail.malScore !== null ? detail.malScore.toFixed(2) : '—', sub: detail.malScore !== null ? '/ 10' : 'Anime score' },
            ].map((stat) => (
              <div key={stat.label} className="panel p-3">
                <div className="text-[11px] font-medium text-[var(--on-surface-variant)]">{stat.label}</div>
                <div className="mt-0.5 text-xl font-bold tabular-nums text-[var(--primary-text)]">{stat.value}</div>
                <div className="text-[11px] tabular-nums text-[var(--on-surface-variant)]">{stat.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="panel p-4">
              <div className="mb-2 text-xs font-semibold text-[var(--on-surface)]">Genres & subgenres</div>
              <div className="flex flex-wrap gap-1.5">
                {detail.genres.map((g) => (
                  <Link key={g} to={`/explore?q=${encodeURIComponent(`genre:${g}`)}`} className="chip chip-active">{g}</Link>
                ))}
                {detail.subgenres.map((s) => (
                  <Link key={s} to={`/explore?q=${encodeURIComponent(`sub:"${s}"`)}`} className="chip">{s}</Link>
                ))}
                {detail.demographic && <span className="chip">{detail.demographic}</span>}
                {detail.sourceMaterial && <span className="chip">Source: {detail.sourceMaterial}</span>}
              </div>
            </div>

            <div className="panel space-y-2.5 p-4">
              <div className="text-xs font-semibold text-[var(--on-surface)]">Vibe spectrum</div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-[var(--on-surface-variant)]">
                  <span>Slow burn</span><span className="tabular-nums">Pacing · {detail.pacingScore ?? 50}</span><span>Kinetic</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--surface-highest)]">
                  <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${detail.pacingScore ?? 50}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-[var(--on-surface-variant)]">
                  <span>Light / warm</span><span className="tabular-nums">Tone · {detail.toneScore ?? 50}</span><span>Dark / bleak</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--surface-highest)]">
                  <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${detail.toneScore ?? 50}%` }} />
                </div>
              </div>
            </div>
          </div>

          <div className="panel p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--on-surface)]">
                Where to watch · {country} (JustWatch via TMDB)
              </span>
              {detail.collectionId && detail.collectionName && (
                <Link to="/franchises" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary-text)] hover:underline">
                  <Layers className="h-3.5 w-3.5" /> {detail.collectionName}
                </Link>
              )}
            </div>
            {regionProviders.length ? (
              <div className="flex flex-wrap gap-2">
                {regionProviders.map((p) => (
                  <span
                    key={`${p.name}-${p.mode}`}
                    className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--primary-text)]"
                  >
                    {p.name}
                    <span className="text-[10px] font-medium capitalize opacity-80">{p.mode}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--on-surface-variant)]">
                No streaming, rent, or free provider indexed for {country} yet. Switch region inside Theme to inspect US/UK availability.
              </p>
            )}
          </div>

          {/* Strictly Private Watch Log (zero other users' data) */}
          <div className="panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--on-surface)]">My Watch Log</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void updateState({ isFavorite: !detail.me.isFavorite }, detail.me.isFavorite ? 'Removed from favorites' : 'Added to favorites')}
                  className={`chip ${detail.me.isFavorite ? 'chip-active' : ''}`}
                >
                  <Heart className="h-3.5 w-3.5" /> Favorite
                </button>
                {lists.length > 0 && (
                  <div className="inline-flex items-center gap-1.5">
                    <BookmarkPlus className="h-3.5 w-3.5 text-[var(--on-surface-variant)]" />
                    <select
                      aria-label="Add to private list"
                      defaultValue=""
                      onChange={(e) => {
                        const chosen = lists.find((l) => l.listId === e.target.value);
                        if (chosen) void addToList(chosen.listId, chosen.name);
                        e.target.value = '';
                      }}
                      className="wi-input px-2 py-1 text-xs"
                    >
                      <option value="">Add to list…</option>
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
                className="wi-input px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                min={0}
                max={detail.episodeCount ?? 999}
                placeholder={detail.episodeCount ? `Ep / ${detail.episodeCount}` : 'Ep prog'}
                value={epDraft}
                onChange={(e) => setEpDraft(e.target.value)}
                className="wi-input px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                type="text"
                placeholder="Private note (only visible to you)…"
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
                    'Saved private watch log',
                  )
                }
                className="btn-primary px-4 py-1.5 text-xs"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </section>

      {detail.animeCours.length > 0 && (
        <section className="panel p-5">
          <h2 className="font-display mb-3 text-2xl">Cour & Episode Ledger</h2>
          <div className="space-y-3">
            {detail.animeCours.map((cour, i) => (
              <div key={i} className="rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-container)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-[var(--primary-text)]">
                      {cour.format} · {cour.season} {cour.seasonYear}
                    </span>
                    <h3 className="font-display text-lg text-[var(--on-surface)]">{cour.title}</h3>
                  </div>
                  <div className="text-xs tabular-nums text-[var(--on-surface-variant)]">
                    {cour.episodes ?? '—'} episodes · Score {cour.score ?? '—'}
                  </div>
                </div>
                {cour.episodesList && cour.episodesList.length > 0 && (
                  <div className="mt-3 divide-y divide-[var(--outline-variant)] border-t border-[var(--outline-variant)]">
                    {cour.episodesList.map((ep) => (
                      <div key={ep.ep} className="flex items-center justify-between py-1.5 text-xs">
                        <span>
                          <span className="mr-2 font-semibold tabular-nums text-[var(--primary-text)]">
                            EP {String(ep.ep).padStart(2, '0')}
                          </span>
                          {ep.title}
                        </span>
                        <span className="text-[11px] tabular-nums text-[var(--on-surface-variant)]">{ep.runtimeMin}m</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="panel p-4">
          <h2 className="font-display mb-3 text-xl">Cast & core crew</h2>
          <div className="divide-y divide-[var(--outline-variant)]">
            {detail.credits.map((cr, idx) => (
              <div key={`${cr.personId}-${cr.role}-${idx}`} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <Link to={`/people?id=${cr.personId}`} className="font-medium text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                  {cr.name}
                </Link>
                <span className="truncate text-[11px] capitalize text-[var(--on-surface-variant)]">
                  {cr.role.replace('_', ' ')}{cr.characterName ? ` · ${cr.characterName}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl">Weighted tags</h2>
            {detail.tags.some((t) => t.isSpoiler) && (
              <button
                type="button"
                onClick={() => setRevealSpoilers((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary-text)] hover:underline"
              >
                {revealSpoilers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealSpoilers ? 'Hide spoilers' : 'Reveal spoilers'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {detail.tags.map((t) => (
              <span
                key={`${t.label}-${t.tagType}`}
                className={`chip ${t.isSpoiler && !revealSpoilers ? 'spoiler-blur cursor-pointer' : ''}`}
                title={t.isSpoiler ? 'Spoiler tag — hover or click Reveal' : t.tagType}
                onClick={() => t.isSpoiler && setRevealSpoilers(true)}
              >
                {t.label}
                {t.rank !== null && <span className="text-[10px] font-semibold tabular-nums text-[var(--primary-text)]">{t.rank}%</span>}
              </span>
            ))}
          </div>
        </div>

        <div className="panel space-y-4 p-4">
          <div>
            <h2 className="font-display mb-2 text-xl">Awards & box office</h2>
            {detail.awardDetails.length > 0 ? (
              <ul className="space-y-1.5 text-xs">
                {detail.awardDetails.map((a, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <Award className={`h-3.5 w-3.5 shrink-0 ${a.result === 'winner' ? 'text-[var(--primary-text)]' : 'text-[var(--on-surface-variant)]'}`} />
                    <span>{a.body} {a.year} — {a.category} ({a.result})</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--on-surface-variant)]">No festival honours recorded yet.</p>
            )}
          </div>

          {(detail.budgetUsd || detail.revenueUsd) && (
            <div className="space-y-1 border-t border-[var(--outline-variant)] pt-3 text-xs tabular-nums">
              {detail.budgetUsd && <div className="flex justify-between"><span className="text-[var(--on-surface-variant)]">Budget</span><span>${(detail.budgetUsd / 1_000_000).toFixed(1)}M</span></div>}
              {detail.revenueUsd && <div className="flex justify-between"><span className="text-[var(--on-surface-variant)]">Revenue</span><span>${(detail.revenueUsd / 1_000_000).toFixed(1)}M</span></div>}
              {detail.roiRatio && <div className="flex justify-between font-semibold text-[var(--primary-text)]"><span>ROI multiple</span><span>{detail.roiRatio}×</span></div>}
            </div>
          )}

          {detail.locations.length > 0 && (
            <div className="border-t border-[var(--outline-variant)] pt-3">
              <div className="mb-1.5 text-xs font-semibold text-[var(--on-surface)]">Locations</div>
              <div className="flex flex-wrap gap-1.5">
                {detail.locations.map((l, i) => (
                  <span key={i} className="chip"><MapPin className="h-3 w-3" /> {l.label} ({l.type})</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {detail.related.length > 0 && (
        <section>
          <h2 className="surface-backing font-display mb-3 text-2xl">Related titles</h2>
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
