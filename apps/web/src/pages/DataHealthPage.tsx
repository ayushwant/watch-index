import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, type SourcesStatusResponse } from '../lib/api';
import { useApp } from '../theme';

const STATUS_BADGE: Record<string, string> = {
  healthy: 'border-[var(--success)] text-[var(--success)]',
  optional: 'border-[var(--warning)] text-[var(--warning)]',
  stale: 'border-[var(--warning)] text-[var(--warning)]',
  offline: 'border-[var(--error)] text-[var(--error)]',
};

export const DataHealthPage: React.FC = () => {
  const { profile, notify } = useApp();
  const [data, setData] = useState<SourcesStatusResponse | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = () => {
    api.getSourcesStatus().then(setData).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const triggerSync = async () => {
    setSyncing(true);
    try {
      const res = await api.triggerSync();
      notify(res.message || (res.mode === 'dispatched' ? 'GitHub Actions sync triggered.' : 'Sync logged.'));
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync trigger failed.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="surface-backing flex flex-wrap items-end justify-between gap-4 border-b border-[var(--outline-variant)] pb-4">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-text)]">
            <Activity className="h-3.5 w-3.5" /> Source Ledger & Weekly Sync
          </div>
          <h1 className="font-display mt-1 text-3xl">Data Health & Sync Ledger</h1>
          <p className="mt-1 tabular-nums text-xs text-[var(--on-surface-variant)]">
            Snapshot {data?.snapshotVersion ?? '—'} · {data?.totalTitles.toLocaleString() ?? '—'} titles ({data?.adultIndexedCount ?? 0} isAdult=1 indexed, hidden by default)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void triggerSync()}
          disabled={syncing || profile?.role !== 'admin'}
          className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{profile?.role === 'admin' ? 'Trigger Catalog Sync' : 'Admin Only'}</span>
        </button>
      </div>

      {/* 8 Free Source Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data?.sources.map((s) => (
          <div key={s.source} className="panel flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--on-surface)]">{s.label}</h2>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGE[s.status] ?? ''}`}>
                  {s.status}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--on-surface-variant)]">{s.note}</p>
            </div>
            <div className="mt-3 space-y-1 border-t border-[var(--outline-variant)] pt-2.5 tabular-nums text-[11px] text-[var(--on-surface-variant)]">
              <div className="flex justify-between"><span>Records</span><span className="font-medium text-[var(--on-surface)]">{s.recordCount.toLocaleString()}</span></div>
              <div className="flex justify-between"><span>Latency</span><span className="font-medium text-[var(--on-surface)]">{s.latencyMs !== null ? `${s.latencyMs} ms` : '—'}</span></div>
              <div className="flex justify-between"><span>Last sync</span><span className="font-medium text-[var(--on-surface)]">{s.lastSyncAt ? s.lastSyncAt.slice(0, 10) : 'Pending'}</span></div>
            </div>
          </div>
        ))}
      </div>

      {/* Sync Run Log */}
      <section className="space-y-3">
        <div className="surface-backing inline-flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--primary-text)]" />
          <h2 className="font-display text-xl">Recent Sync Runs</h2>
        </div>
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="border-b border-[var(--outline-variant)] bg-[var(--surface-high)] text-[11px] font-semibold text-[var(--on-surface-variant)]">
              <tr>
                <th className="px-3.5 py-2.5">Run</th>
                <th className="px-3.5 py-2.5">Started</th>
                <th className="px-3.5 py-2.5">Trigger</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">Rows</th>
                <th className="px-3.5 py-2.5 text-right">DB Size</th>
                <th className="px-3.5 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--outline-variant)] bg-[var(--surface-low)]">
              {data?.syncRuns.map((r) => (
                <tr key={r.runId}>
                  <td className="px-3.5 py-2.5 tabular-nums font-medium">#{r.runId}</td>
                  <td className="px-3.5 py-2.5 tabular-nums text-[11px]">{r.startedAt.replace('T', ' ').slice(0, 16)}</td>
                  <td className="px-3.5 py-2.5 text-[11px] capitalize">{r.triggerType}</td>
                  <td className="px-3.5 py-2.5 text-[11px] font-semibold capitalize text-[var(--primary-text)]">{r.status}</td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums">{r.rowsTotal.toLocaleString()}</td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums">{r.dbSizeMb ? `${r.dbSizeMb.toFixed(1)} MB` : '—'}</td>
                  <td className="px-3.5 py-2.5 text-[11px] text-[var(--on-surface-variant)]">{r.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
