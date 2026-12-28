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
      <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-5 md:px-6 lg:pb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[var(--on-surface)]">
              Live data source status
            </span>
            <span className="text-xs font-semibold tabular-nums text-[var(--primary-text)]">
              {totalTitles.toLocaleString()} indexed
            </span>
          </div>
          <Link
            to="/health"
            className="text-xs font-medium text-[var(--on-surface-variant)] underline-offset-4 hover:text-[var(--primary-text)] hover:underline"
          >
            Inspect sync ledger →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {sources.slice(0, 8).map((s) => (
            <Link
              key={s.source}
              to="/health"
              className="flex flex-col justify-between rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-3 py-2.5 transition-colors hover:border-[var(--primary-border)] hover:bg-[var(--surface-high)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[var(--on-surface)]">{s.label}</span>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: DOT_COLOR[s.status] }}
                  aria-label={s.status}
                />
              </div>
              <div className="mt-1 truncate text-[11px] tabular-nums text-[var(--on-surface-variant)]">
                {s.status === 'healthy' && s.latencyMs !== null
                  ? `${s.latencyMs} ms · ${s.recordCount.toLocaleString()} hits`
                  : s.status === 'optional'
                    ? `Optional · ${s.recordCount.toLocaleString()} cached`
                    : `Cached · ${s.recordCount.toLocaleString()} hits`}
              </div>
            </Link>
          ))}
        </div>

        <p className="mt-4 text-[11px] text-[var(--on-surface-variant)]">
          Sources: IMDb Non-Commercial · TMDB + JustWatch · AniList · Fribb · Manami · TVmaze (CC BY-SA 4.0) · Wikidata (CC0) · OMDb · Kitsu · Jikan (MAL). Personal index — zero video hosting.
        </p>
      </div>
    </footer>
  );
};
