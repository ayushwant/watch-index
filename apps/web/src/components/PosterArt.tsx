import React, { useState } from 'react';
import { formatRuntimeLabel, type TitleSummary } from '@watchindex/shared';
import { useApp } from '../theme';

interface PosterArtProps {
  title: Pick<
    TitleSummary,
    | 'title'
    | 'originalTitle'
    | 'releaseYear'
    | 'runtimeMin'
    | 'episodeCount'
    | 'totalBingeMin'
    | 'originalLanguage'
    | 'imdbRating'
    | 'kind'
    | 'categoryTags'
    | 'genres'
    | 'leadCredits'
    | 'posterPath'
    | 'backdropPath'
    | 'anilistCoverUrl'
    | 'isBw'
  >;
  variant?: 'poster' | 'backdrop' | 'compact';
  className?: string;
  topBadges?: React.ReactNode;
  showCornerRating?: boolean;
}

const KIND_LABELS: Record<string, string> = {
  movie: 'FILM',
  series: 'SERIES',
  miniseries: 'MINISERIES',
  short: 'SHORT',
  tv_movie: 'TV FILM',
  tv_special: 'SPECIAL',
  ova: 'OVA',
  ona: 'ONA',
  music_video: 'VIDEO',
};

export const PosterArt: React.FC<PosterArtProps> = ({
  title,
  variant = 'poster',
  className = '',
  topBadges,
  showCornerRating = false,
}) => {
  const { archivalPlatesOnly } = useApp();
  const [imgFailed, setImgFailed] = useState(false);

  const src =
    variant === 'backdrop'
      ? title.backdropPath
        ? `https://image.tmdb.org/t/p/w780${title.backdropPath}`
        : null
      : title.posterPath
        ? `https://image.tmdb.org/t/p/w342${title.posterPath}`
        : title.anilistCoverUrl || null;

  const showImage = Boolean(src) && !imgFailed && !archivalPlatesOnly;
  const aspectClass =
    variant === 'backdrop'
      ? 'aspect-[16/9]'
      : variant === 'compact'
        ? 'aspect-[2/3] w-16 shrink-0'
        : 'aspect-[2/3] w-full';

  const isAnime = title.categoryTags.includes('anime');
  const tagLabel = isAnime ? 'ANIME' : KIND_LABELS[title.kind] ?? title.kind.toUpperCase();
  const runtimeLabel = formatRuntimeLabel(title.runtimeMin, title.episodeCount, title.totalBingeMin);

  if (showImage && src) {
    return (
      <div
        className={`relative overflow-hidden border border-[var(--outline-variant)] bg-[var(--surface-container)] rounded-[2px] ${aspectClass} ${className}`}
      >
        <img
          src={src}
          alt={title.title}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover transition-transform duration-300 ${title.isBw ? 'grayscale contrast-110' : ''}`}
        />
        {topBadges && (
          <div className="pointer-events-none absolute left-1.5 top-1.5 flex flex-wrap gap-1">
            {topBadges}
          </div>
        )}
        {showCornerRating && title.imdbRating && (
          <div className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-[2px] border border-[var(--outline-variant)] bg-[var(--surface-dim)]/95 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[var(--primary-text)]">
            {title.imdbRating.toFixed(1)}
          </div>
        )}
        {variant === 'backdrop' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, var(--surface) 4%, rgba(23,21,18,0.18) 55%, rgba(23,21,18,0.08) 100%)',
            }}
          />
        )}
      </div>
    );
  }

  // Archival typographic plate (Screening Room signature fallback)
  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden border border-[var(--outline-variant)] rounded-[2px] ${aspectClass} ${className}`}
      style={{
        backgroundColor: 'var(--surface-container)',
        backgroundImage:
          'repeating-linear-gradient(0deg, transparent, transparent 23px, rgba(128,128,128,0.06) 24px)',
      }}
    >
      {/* Top archival corner marks — inline badges cleanly replace label with zero overlap */}
      <div className={`flex items-center justify-between gap-1.5 border-b border-[var(--outline-variant)] ${variant === 'compact' ? 'px-1.5 py-1' : 'px-2.5 py-2'}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {topBadges ? (
            topBadges
          ) : (
            <span className="font-mono-num text-[9px] tracking-[0.14em] uppercase text-[var(--primary-text)]">
              {variant === 'compact' ? (title.releaseYear ?? '—') : tagLabel}
            </span>
          )}
        </div>
        {variant !== 'compact' && (
          <span className="shrink-0 font-mono-num text-[10px] text-[var(--on-surface-variant)]">
            {title.releaseYear ?? '—'} · {(title.originalLanguage ?? '—').toUpperCase()}
          </span>
        )}
      </div>

      {/* Center typographic specimen */}
      <div className={`flex flex-1 flex-col justify-center ${variant === 'compact' ? 'px-1.5 py-1' : variant === 'backdrop' ? 'px-6 py-5' : 'px-3 py-4'}`}>
        {variant !== 'compact' && title.genres.length > 0 && (
          <p className="mb-1.5 font-mono-num text-[9px] uppercase tracking-[0.14em] text-[var(--on-surface-variant)]">
            {title.genres.slice(0, 2).join(' / ')}
          </p>
        )}
        <p
          className={`font-display leading-[1.06] text-[var(--on-surface)] ${
            variant === 'compact'
              ? 'line-clamp-3 text-[11px]'
              : variant === 'backdrop'
                ? 'text-3xl md:text-5xl max-w-xl'
                : 'line-clamp-3 text-xl md:text-2xl'
          }`}
        >
          {title.title}
        </p>
        {variant !== 'compact' && title.leadCredits[0] && (
          <p className="mt-2 truncate text-[11px] text-[var(--on-surface-variant)]">
            {title.leadCredits[0]}
          </p>
        )}
      </div>

      {/* Bottom ledger line */}
      {variant !== 'compact' && (
        <div className="flex items-center justify-between border-t border-[var(--outline-variant)] px-3 py-2">
          <span className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">{runtimeLabel}</span>
          <span className="font-mono-num text-[11px] font-medium text-[var(--primary-text)]">
            {title.imdbRating ? `IMDb ${title.imdbRating.toFixed(1)}` : 'PLATE'}
          </span>
        </div>
      )}
    </div>
  );
};
