import React from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Check, Scale, Sparkles } from 'lucide-react';
import { formatRuntimeLabel, type TitleCardSummary } from '@watchindex/shared';
import { PosterArt } from './PosterArt';
import { useApp } from '../theme';
import { api } from '../lib/api';

interface TitleCardProps {
  title: TitleCardSummary;
  variant?: 'poster' | 'compact';
  onUpdated?: () => void;
}

export const TitleCard: React.FC<TitleCardProps> = ({ title, variant = 'poster', onUpdated }) => {
  const { compareIds, toggleCompare, notify } = useApp();
  const inCompare = compareIds.includes(title.uid);
  const runtimeLabel = formatRuntimeLabel(title.runtimeMin, title.episodeCount, title.totalBingeMin);

  const quickToggleStatus = async (e: React.MouseEvent, status: 'plan' | 'watched') => {
    e.preventDefault();
    e.stopPropagation();
    const next = title.me.status === status ? null : status;
    try {
      await api.patchTitleState(title.uid, { status: next });
      notify(next ? `Marked "${title.title}" as ${next}` : `Cleared status for "${title.title}"`);
      onUpdated?.();
    } catch {
      notify('Could not update status.');
    }
  };

  if (variant === 'compact') {
    return (
      <Link
        to={`/title/${title.uid}`}
        className="group panel flex items-start gap-3 p-3 transition-colors hover:border-[var(--primary-border)] hover:bg-[var(--surface-container)]"
      >
        <PosterArt title={title} variant="compact" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display truncate text-base leading-snug text-[var(--on-surface)] group-hover:text-[var(--primary-text)]">
                {title.title}
              </h3>
              <p className="mt-0.5 text-[11px] tabular-nums text-[var(--on-surface-variant)]">
                {title.releaseYear ?? '—'} · {runtimeLabel} · {(title.originalLanguage ?? '—').toUpperCase()}
                {title.cert ? ` · ${title.cert}` : ''}
                {title.isAdult ? ' · Adult' : ''}
              </p>
            </div>
            <div className="shrink-0 text-right tabular-nums">
              <div className="text-sm font-bold text-[var(--primary-text)]">
                {title.imdbRating ? title.imdbRating.toFixed(1) : '—'}
              </div>
              <div className="text-[10px] text-[var(--on-surface-variant)]">
                {title.imdbVotes >= 1000 ? `${Math.round(title.imdbVotes / 1000)}k` : title.imdbVotes}
              </div>
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {title.genres.slice(0, 3).map((g) => (
              <span
                key={g}
                className="rounded-[6px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-1.5 py-0.5 text-[11px] text-[var(--on-surface-variant)]"
              >
                {g}
              </span>
            ))}
            {title.providers.slice(0, 2).map((p) => (
              <span
                key={`${p.name}-${p.mode}`}
                className="rounded-[6px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--primary-text)]"
              >
                {p.name}
              </span>
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="truncate text-xs text-[var(--on-surface-variant)]">
              {title.leadCredits.slice(0, 2).join(', ') || title.studios[0] || '—'}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={(e) => void quickToggleStatus(e, 'plan')}
                title="Plan to watch"
                aria-label="Plan to watch"
                className={`rounded-[7px] border p-1.5 ${
                  title.me.status === 'plan'
                    ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleCompare(title.uid);
                }}
                title="Compare"
                aria-label="Compare"
                className={`rounded-[7px] border p-1.5 ${
                  inCompare
                    ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
                }`}
              >
                <Scale className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </Link>
    );
  }

  const topBadges =
    title.isAdult || title.categoryTags.includes('anime') || (title.hiddenGemScore ?? 0) >= 65 ? (
      <>
        {title.isAdult && (
          <span className="rounded-[6px] bg-[var(--error)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
            isAdult=1
          </span>
        )}
        {title.categoryTags.includes('anime') && (
          <span className="rounded-[6px] border border-[var(--outline-variant)] bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--on-surface)]">
            Anime
          </span>
        )}
        {(title.hiddenGemScore ?? 0) >= 65 && (
          <span className="inline-flex items-center gap-0.5 rounded-[6px] border border-[var(--primary-border)] bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--primary-text)]">
            <Sparkles className="h-2.5 w-2.5" /> Gem
          </span>
        )}
      </>
    ) : undefined;

  return (
    <article className="group flex flex-col">
      <Link to={`/title/${title.uid}`} className="block">
        <PosterArt title={title} variant="poster" topBadges={topBadges} showCornerRating />
      </Link>

      <div className="poster-card-meta mt-2 flex flex-1 flex-col justify-between">
        <div>
          <Link
            to={`/title/${title.uid}`}
            className="font-display line-clamp-1 text-[15px] leading-snug text-[var(--on-surface)] transition-colors group-hover:text-[var(--primary-text)]"
          >
            {title.title}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] tabular-nums text-[var(--on-surface-variant)]">
            <span>{title.releaseYear ?? '—'}</span>
            <span>·</span>
            <span>{runtimeLabel}</span>
            <span>·</span>
            <span>{(title.originalLanguage ?? '—').toUpperCase()}</span>
            {title.cert && (
              <>
                <span>·</span>
                <span>{title.cert}</span>
              </>
            )}
          </p>
          <p className="mt-0.5 truncate text-xs text-[var(--on-surface-variant)]">
            {title.leadCredits[0] ?? title.genres.slice(0, 2).join(', ')}
          </p>
        </div>

        <div className="mt-2 flex items-center justify-between border-t border-[var(--outline-variant)] pt-2">
          <div className="min-w-0 truncate text-[11px] font-medium">
            {title.providers[0] ? (
              <span className="truncate text-[var(--primary-text)]">{title.providers[0].name}</span>
            ) : (
              <span className="text-[var(--on-surface-variant)]">No stream listed</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(e) => void quickToggleStatus(e, 'watched')}
              aria-label="Mark watched"
              title="Mark watched"
              className={`rounded-[7px] border p-1 ${
                title.me.status === 'watched'
                  ? 'border-[var(--success)] bg-[#e8f6ef] text-[var(--success)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => void quickToggleStatus(e, 'plan')}
              aria-label="Plan to watch"
              title="Plan to watch"
              className={`rounded-[7px] border p-1 ${
                title.me.status === 'plan'
                  ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleCompare(title.uid);
              }}
              aria-label="Add to compare"
              title="Add to compare"
              className={`rounded-[7px] border p-1 ${
                inCompare
                  ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
