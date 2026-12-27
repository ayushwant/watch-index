import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SourceHealth } from '@watchindex/shared';
import { api } from '../lib/api';

const DOT_COLOR: Record<SourceHealth['status'], string> = {
  healthy: 'var(--success)',
  optional: 'var(--warning)',
  stale: 'var(--warning)',
  offline: 'var(--error)',
};

export const ApiStatusStrip: React.FC = () => {
  const [sources, setSources] = useState<SourceHealth[]>([]);
  const [totalTitles, setTotalTitles] = useState<number>(0);

  useEffect(() => {
    let active = true;
    api
      .getSourcesStatus()
      .then((res) => {
        if (!active) return;
        setSources(res.sources);
        setTotalTitles(res.totalTitles);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!sources.length) return null;

  return (
    <footer className="mt-10 border-t border-[var(--outline-variant)] bg-[var(--surface-dim)]">
      <div className="mx-auto max-w-[1440px] px-4 pt-5 pb-24 md:px-6 lg:pb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--on-surface-variant)]">
              Live Data Source Status
            </span>
            <span className="font-mono-num text-[10px] text-[var(--primary-text)]">
              {totalTitles.toLocaleString()} indexed
            </span>
          </div>
          <Link
            to="/health"
            className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)] underline-offset-4 hover:text-[var(--primary-text)] hover:underline"
          >
            Inspect sync ledger →
          </Link>
        </div>

        {/* Balanced 4x2 desktop grid / 2x4 mobile grid matching reference strip */}
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {sources.slice(0, 8).map((s) => (
            <Link
              key={s.source}
              to="/health"
              className="flex flex-col justify-between rounded-[3px] border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3 py-2.5 transition-colors hover:border-[var(--outline)] hover:bg-[var(--surface-container)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[var(--on-surface)]">{s.label}</span>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: DOT_COLOR[s.status] }}
                  aria-label={s.status}
                />
              </div>
              <div className="mt-1 truncate font-mono-num text-[10px] text-[var(--on-surface-variant)]">
                {s.status === 'healthy' && s.latencyMs !== null
                  ? `${s.latencyMs} ms · ${s.recordCount} hits`
                  : s.status === 'optional'
                    ? `Optional · ${s.recordCount} cached`
                    : `Cached · ${s.recordCount} hits`}
              </div>
            </Link>
          ))}
        </div>

        <p className="mt-4 font-mono-num text-[10px] text-[var(--on-surface-variant)] opacity-80">
          Sources: IMDb Non-Commercial · TMDB + JustWatch · AniList · Fribb · Manami · TVmaze (CC BY-SA 4.0) · Wikidata (CC0) · OMDb · Kitsu · Jikan (MAL). Private household index — zero video hosting.
        </p>
      </div>
    </footer>
  );
};
