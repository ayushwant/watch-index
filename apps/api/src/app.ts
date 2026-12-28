import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Client } from '@libsql/client';
import type { AppVariables, Env } from './env.js';
import { getWorkerDb, ensureUsersThemeColumns } from './db.js';
import { resolveUser } from './auth.js';
import { searchRoutes } from './routes/search.js';
import { titleRoutes } from './routes/titles.js';
import { userRoutes } from './routes/user.js';
import { systemRoutes } from './routes/system.js';

export function createApp(options?: { db?: Client; resolveDb?: (env: Env) => Client }) {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => origin || '*',
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'X-Dev-User-Email', 'X-Guest-Profile-Id', 'Cf-Access-Authenticated-User-Email'],
      maxAge: 86400,
    }),
  );

  // Open liveness check
  app.get('/ping', (c) => c.json({ ok: true, service: 'watchindex-api' }));

  app.use('/api/v1/*', async (c, next) => {
    try {
      const db = options?.db ?? (options?.resolveDb ? options.resolveDb(c.env ?? {}) : getWorkerDb(c.env ?? {}));
      c.set('db', db);
      if (c.req.path === '/api/v1/health') {
        await next();
        return;
      }
      await ensureUsersThemeColumns(db);
      const user = await resolveUser(db, c.req.raw.headers, c.req.url, c.env ?? {});
      c.set('user', user);
      await next();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal error';
      if (message === 'UNAUTHENTICATED') {
        return c.json({ error: 'Authentication required via Cloudflare Zero Trust Access.' }, 401);
      }
      console.error('[api error]', message);
      return c.json({ error: message }, 500);
    }
  });

  app.route('/api/v1', searchRoutes);
  app.route('/api/v1', titleRoutes);
  app.route('/api/v1', userRoutes);
  app.route('/api/v1', systemRoutes);

  app.onError((err, c) => {
    console.error('[unhandled error]', err);
    return c.json({ error: err.message || 'Internal server error' }, 500);
  });

  return app;
}
