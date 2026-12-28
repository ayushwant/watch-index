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
  movie: 'Film',
  series: 'Series',
  miniseries: 'Miniseries',
  short: 'Short',
  tv_movie: 'TV Film',
  tv_special: 'Special',
  ova: 'OVA',
  ona: 'ONA',
  music_video: 'Video',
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
  const tagLabel = isAnime ? 'Anime' : KIND_LABELS[title.kind] ?? title.kind;
  const runtimeLabel = formatRuntimeLabel(title.runtimeMin, title.episodeCount, title.totalBingeMin);

  if (showImage && src) {
    return (
      <div
        className={`poster-card-art relative overflow-hidden rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-container)] ${aspectClass} ${className}`}
      >
        <img
          src={src}
          alt={title.title}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover transition-transform duration-300 ${title.isBw ? 'grayscale contrast-105' : ''}`}
        />
        {topBadges && (
          <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap gap-1">
            {topBadges}
          </div>
        )}
        {showCornerRating && title.imdbRating && (
          <div className="pointer-events-none absolute bottom-2 right-2 rounded-[7px] border border-white/20 bg-[#142238]/90 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
            {title.imdbRating.toFixed(1)}
          </div>
        )}
      </div>
    );
  }

  // Clean light Catalog text plate fallback
  return (
    <div
      className={`poster-card-art relative flex flex-col justify-between overflow-hidden rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-high)] ${aspectClass} ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-1.5 border-b border-[var(--outline-variant)] bg-[var(--surface-low)] ${
          variant === 'compact' ? 'px-1.5 py-1' : 'px-2.5 py-2'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {topBadges ? (
            topBadges
          ) : (
            <span className="text-[11px] font-semibold text-[var(--primary-text)]">
              {variant === 'compact' ? (title.releaseYear ?? '—') : tagLabel}
            </span>
          )}
        </div>
        {variant !== 'compact' && (
          <span className="shrink-0 text-[11px] tabular-nums text-[var(--on-surface-variant)]">
            {title.releaseYear ?? '—'} · {(title.originalLanguage ?? '—').toUpperCase()}
          </span>
        )}
      </div>

      <div
        className={`flex flex-1 flex-col justify-center ${
          variant === 'compact'
            ? 'px-1.5 py-1'
            : variant === 'backdrop'
              ? 'px-6 py-5'
              : 'px-3 py-4'
        }`}
      >
        {variant !== 'compact' && title.genres.length > 0 && (
          <p className="mb-1 text-[11px] font-medium text-[var(--on-surface-variant)]">
            {title.genres.slice(0, 2).join(' · ')}
          </p>
        )}
        <p
          className={`font-display leading-[1.15] text-[var(--on-surface)] ${
            variant === 'compact'
              ? 'line-clamp-3 text-[11px]'
              : variant === 'backdrop'
                ? 'max-w-xl text-2xl md:text-4xl'
                : 'line-clamp-3 text-base md:text-lg'
          }`}
        >
          {title.title}
        </p>
        {variant !== 'compact' && title.leadCredits[0] && (
          <p className="mt-1.5 truncate text-xs text-[var(--on-surface-variant)]">
            {title.leadCredits[0]}
          </p>
        )}
      </div>

      {variant !== 'compact' && (
        <div className="flex items-center justify-between border-t border-[var(--outline-variant)] bg-[var(--surface-low)] px-2.5 py-1.5">
          <span className="text-[11px] tabular-nums text-[var(--on-surface-variant)]">{runtimeLabel}</span>
          <span className="text-[11px] font-semibold tabular-nums text-[var(--primary-text)]">
            {title.imdbRating ? `IMDb ${title.imdbRating.toFixed(1)}` : 'Plate'}
          </span>
        </div>
      )}
    </div>
  );
};
