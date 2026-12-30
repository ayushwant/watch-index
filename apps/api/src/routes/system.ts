import { Hono } from 'hono';
import type { SourceHealth } from '@watchindex/shared';
import type { AppVariables, Env } from '../env.js';

export const systemRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

systemRoutes.get('/health', async (c) => {
  const db = c.get('db');
  const started = Date.now();
  const res = await db.execute('SELECT COUNT(*) AS total, SUM(CASE WHEN is_adult = 1 THEN 1 ELSE 0 END) AS adult_count FROM titles');
  return c.json({
    ok: true,
    dbMs: Math.max(1, Date.now() - started),
    totalTitles: Number(res.rows[0]?.total ?? 0),
    adultIndexedCount: Number(res.rows[0]?.adult_count ?? 0),
    snapshotVersion: c.env?.SNAPSHOT_VERSION ?? '2026.12.27-seed',
    defaultCountry: c.env?.DEFAULT_COUNTRY ?? 'IN',
  });
});

systemRoutes.get('/sources/status', async (c) => {
  const db = c.get('db');
  const [srcRes, runsRes, countRes] = await db.batch(
    [
      {
        sql: 'SELECT source, label, status, latency_ms, record_count, last_sync_at, note FROM source_health ORDER BY rowid ASC',
        args: [],
      },
      {
        sql: 'SELECT run_id, started_at, finished_at, trigger_type, status, rows_total, db_size_mb, notes FROM sync_runs ORDER BY run_id DESC LIMIT 12',
        args: [],
      },
      {
        sql: 'SELECT COUNT(*) AS total, SUM(CASE WHEN is_adult = 1 THEN 1 ELSE 0 END) AS adult_count FROM titles',
        args: [],
      },
    ],
    'read',
  );

  const sources: SourceHealth[] = srcRes.rows.map((r) => ({
    source: String(r.source),
    label: String(r.label),
    status: String(r.status) as SourceHealth['status'],
    latencyMs: r.latency_ms !== null && r.latency_ms !== undefined ? Number(r.latency_ms) : null,
    recordCount: Number(r.record_count ?? 0),
    lastSyncAt: r.last_sync_at ? String(r.last_sync_at) : null,
    note: String(r.note ?? ''),
  }));

  c.header('Cache-Control', 'private, max-age=120, stale-while-revalidate=600');
  return c.json({
    snapshotVersion: c.env?.SNAPSHOT_VERSION ?? '2026.12.27-seed',
    totalTitles: Number(countRes.rows[0]?.total ?? 0),
    adultIndexedCount: Number(countRes.rows[0]?.adult_count ?? 0),
    sources,
    syncRuns: runsRes.rows.map((r) => ({
      runId: Number(r.run_id),
      startedAt: String(r.started_at),
      finishedAt: r.finished_at ? String(r.finished_at) : null,
      triggerType: String(r.trigger_type),
      status: String(r.status),
      rowsTotal: Number(r.rows_total ?? 0),
      dbSizeMb: r.db_size_mb !== null && r.db_size_mb !== undefined ? Number(r.db_size_mb) : null,
      notes: String(r.notes ?? ''),
    })),
  });
});

systemRoutes.post('/admin/sync', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role !== 'admin') {
    return c.json({ error: 'Only administrators can trigger catalog sync.' }, 403);
  }

  const repo = c.env?.GH_REPO ?? 'ayushwant/watch-index';
  const token = c.env?.GH_DISPATCH_TOKEN;

  if (token) {
    const resp = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/sync-catalog.yml/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'watchindex-worker',
      },
      body: JSON.stringify({ ref: 'main' }),
    });

    if (!resp.ok) {
      const msg = await resp.text().catch(() => 'Dispatch failed');
      return c.json({ error: `GitHub workflow dispatch failed (${resp.status})`, details: msg.slice(0, 200) }, 502);
    }

    await db.execute({
      sql: `INSERT INTO sync_runs (started_at, trigger_type, status, rows_total, notes)
            VALUES (CURRENT_TIMESTAMP, 'manual_dispatch', 'queued', 0, ?)`,
      args: [`Dispatched by ${user.userId}`],
    });
    return c.json({ ok: true, mode: 'dispatched', repo });
  }

  await db.execute({
    sql: `INSERT INTO sync_runs (started_at, finished_at, trigger_type, status, rows_total, notes)
          VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'manual_note', 'skipped', 0, ?)`,
    args: ['GH_DISPATCH_TOKEN not set — run Sync Catalog from GitHub Actions tab or configure Worker secret.'],
  });

  return c.json({
    ok: true,
    mode: 'instructions',
    message: 'Set GH_DISPATCH_TOKEN on Cloudflare Workers to dispatch GitHub Actions directly, or trigger Sync Catalog manually in GitHub Actions.',
    workflowUrl: `https://github.com/${repo}/actions/workflows/sync-catalog.yml`,
  });
});
