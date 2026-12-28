import React, { useEffect, useState } from 'react';
import { Layers } from 'lucide-react';
import type { TitleSummary } from '@watchindex/shared';
import { api, type FranchiseSummary } from '../lib/api';
import { useApp } from '../theme';
import { TitleCard } from '../components/TitleCard';

export const FranchisesPage: React.FC = () => {
  const { country } = useApp();
  const [franchises, setFranchises] = useState<FranchiseSummary[]>([]);
  const [active, setActive] = useState<{ name: string; titles: TitleSummary[] } | null>(null);

  useEffect(() => {
    api.getFranchises().then((res) => {
      setFranchises(res.franchises);
      if (res.franchises[0]) {
        api.getFranchise(res.franchises[0].collectionId, country).then(setActive).catch(() => {});
      }
    }).catch(() => {});
  }, [country]);

  return (
    <div className="space-y-6">
      <div className="surface-backing border-b border-[var(--outline-variant)] pb-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-text)]">
          <Layers className="h-3.5 w-3.5" /> Collections & Trilogies
        </div>
        <h1 className="font-display mt-1 text-3xl">Franchises & Universes</h1>
        <p className="mt-1 text-sm text-[var(--on-surface-variant)]">
          Inspect complete trilogies, sagas, and multi-film collections with total watch-time calculations.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {franchises.map((f) => {
          const isSel = active?.name === f.name;
          const hrs = (f.totalMinutes / 60).toFixed(1).replace(/\.0$/, '');
          return (
            <button
              key={f.collectionId}
              type="button"
              onClick={() => api.getFranchise(f.collectionId, country).then(setActive).catch(() => {})}
              className={`panel p-4 text-left transition-colors ${isSel ? 'border-[var(--primary)] bg-[var(--primary-soft)]' : 'hover:border-[var(--outline)]'}`}
            >
              <h2 className="font-display text-lg text-[var(--on-surface)]">{f.name}</h2>
              <div className="mt-1.5 tabular-nums text-xs text-[var(--on-surface-variant)]">
                {f.titleCount} entries · {f.startYear ?? '—'}–{f.endYear ?? '—'} · {hrs}h total
              </div>
              <div className="mt-1 tabular-nums text-xs font-semibold text-[var(--primary-text)]">
                Avg IMDb {f.avgRating ?? '—'}
              </div>
            </button>
          );
        })}
      </div>

      {active && (
        <section className="space-y-3">
          <h2 className="surface-backing font-display inline-block text-2xl">{active.name}</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {active.titles.map((t) => (
              <TitleCard key={t.uid} title={t} variant="poster" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
