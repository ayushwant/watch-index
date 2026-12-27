import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Scale, Trash2, X } from 'lucide-react';
import { formatRuntimeLabel, type TitleDetail } from '@watchindex/shared';
import { api } from '../lib/api';
import { useApp } from '../theme';
import { PosterArt } from '../components/PosterArt';

export const ComparePage: React.FC = () => {
  const { compareIds, toggleCompare, clearCompare, country } = useApp();
  const [items, setItems] = useState<TitleDetail[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!compareIds.length) {
      setItems([]);
      return;
    }
    setLoading(true);
    Promise.all(compareIds.map((id) => api.getTitle(id, country).catch(() => null)))
      .then((res) => setItems(res.filter(Boolean) as TitleDetail[]))
      .finally(() => setLoading(false));
  }, [compareIds, country]);

  if (!compareIds.length) {
    return (
      <div className="panel p-12 text-center">
        <Scale className="mx-auto h-8 w-8 text-[var(--primary-text)]" />
        <h1 className="font-display mt-3 text-4xl">Compare Shortlist is Empty</h1>
        <p className="mx-auto mt-2 max-w-md text-xs text-[var(--on-surface-variant)]">
          Click the scale icon on up to 4 titles in Discover or Explorer to inspect ratings, runtime, pacing, ROI, and {country} availability side-by-side.
        </p>
        <Link to="/explore" className="btn-primary mt-5 inline-flex px-4 py-2 text-xs">
          Browse Explorer →
        </Link>
      </div>
    );
  }

  const rows: Array<{ label: string; render: (t: TitleDetail) => React.ReactNode }> = [
    { label: 'Format', render: (t) => <span className="font-mono-num uppercase text-[11px]">{t.categoryTags.includes('anime') ? 'Anime' : t.kind}</span> },
    { label: 'Release', render: (t) => <span className="font-mono-num">{t.releaseYear ?? '—'}</span> },
    { label: 'Runtime / Binge', render: (t) => <span className="font-mono-num">{formatRuntimeLabel(t.runtimeMin, t.episodeCount, t.totalBingeMin)}</span> },
    { label: 'IMDb Score', render: (t) => <span className="font-mono-num font-semibold text-[var(--primary-text)]">{t.imdbRating?.toFixed(1) ?? '—'}</span> },
    { label: 'IMDb Votes', render: (t) => <span className="font-mono-num">{t.imdbVotes.toLocaleString()}</span> },
    { label: 'Weighted Score', render: (t) => <span className="font-mono-num">{t.weightedScore?.toFixed(2) ?? '—'}</span> },
    { label: 'RT / AniList', render: (t) => <span className="font-mono-num">{t.rtScore ? `${t.rtScore}% RT` : t.anilistScore ? `${t.anilistScore}% AL` : '—'}</span> },
    { label: 'Hidden Gem Index', render: (t) => <span className="font-mono-num">{t.hiddenGemScore ?? '—'} / 100</span> },
    {
      label: 'Pacing (Slow→Fast)',
      render: (t) => (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 bg-[var(--surface-highest)]"><div className="h-full bg-[var(--primary)]" style={{ width: `${t.pacingScore ?? 50}%` }} /></div>
          <span className="font-mono-num text-[10px]">{t.pacingScore ?? 50}</span>
        </div>
      ),
    },
    {
      label: 'Tone (Light→Dark)',
      render: (t) => (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 bg-[var(--surface-highest)]"><div className="h-full bg-[var(--primary)]" style={{ width: `${t.toneScore ?? 50}%` }} /></div>
          <span className="font-mono-num text-[10px]">{t.toneScore ?? 50}</span>
        </div>
      ),
    },
    { label: `${country} Availability`, render: (t) => t.allProviders[country]?.map((p) => p.name).join(', ') || 'None indexed' },
    { label: `${country} Cert`, render: (t) => <span className="font-mono-num">{t.allCerts[country] ?? '—'}</span> },
    { label: 'Genres', render: (t) => t.genres.join(', ') },
    { label: 'Director / Lead', render: (t) => t.leadCredits.slice(0, 2).join(', ') || '—' },
    { label: 'Awards', render: (t) => t.awards.join(', ') || '—' },
    { label: 'Box-Office ROI', render: (t) => <span className="font-mono-num">{t.roiRatio ? `${t.roiRatio}×` : '—'}</span> },
    { label: 'Household Avg', render: (t) => <span className="font-mono-num text-[var(--primary-text)]">{t.householdAvg ?? 'Unrated'}</span> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--outline-variant)] pb-4">
        <div>
          <h1 className="font-display text-4xl">Side-by-Side Comparison</h1>
          <p className="font-mono-num text-[11px] text-[var(--on-surface-variant)]">
            Up to 4 shortlisted titles · {country} region
          </p>
        </div>
        <button type="button" onClick={clearCompare} className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
          <Trash2 className="h-3.5 w-3.5" /> Clear shortlist
        </button>
      </div>

      {loading ? (
        <div className="panel h-64 animate-pulse" />
      ) : (
        <div className="overflow-x-auto rounded-[3px] border border-[var(--outline-variant)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--outline-variant)] bg-[var(--surface-dim)] align-top">
                <th className="w-44 p-3 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">
                  Attribute
                </th>
                {items.map((t) => (
                  <th key={t.uid} className="w-60 p-3">
                    <div className="relative mb-2 max-w-[140px]">
                      <PosterArt title={t} variant="poster" />
                      <button
                        type="button"
                        onClick={() => toggleCompare(t.uid)}
                        aria-label={`Remove ${t.title}`}
                        className="absolute right-1 top-1 rounded-[2px] border border-[var(--outline)] bg-[var(--surface-dim)] p-1 text-[var(--on-surface)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <Link to={`/title/${t.uid}`} className="font-display text-xl text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                      {t.title}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--outline-variant)] bg-[var(--surface-low)]">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="px-3 py-2.5 font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--on-surface-variant)]">
                    {r.label}
                  </td>
                  {items.map((t) => (
                    <td key={t.uid} className="px-3 py-2.5 text-[var(--on-surface)]">
                      {r.render(t)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
