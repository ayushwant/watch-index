import { createClient, type Client } from '@libsql/client/web';
import type { Env } from './env.js';

let cachedUrl: string | undefined;
let cachedClient: Client | null = null;
const migratedClients = new WeakSet<Client>();

/**
 * Uses @libsql/client/web so Turso queries run natively on Cloudflare Workers.
 */
export function getWorkerDb(env: Env): Client {
  const url = env.TURSO_DATABASE_URL;
  if (!url) {
    throw new Error('TURSO_DATABASE_URL is not configured.');
  }
  if (cachedClient && cachedUrl === url) {
    return cachedClient;
  }
  cachedUrl = url;
  cachedClient = createClient({
    url,
    authToken: env.TURSO_AUTH_TOKEN,
  });
  return cachedClient;
}

/**
 * Idempotently adds private theme preference columns to `users` without touching existing data.
 */
export async function ensureUsersThemeColumns(db: Client): Promise<void> {
  if (migratedClients.has(db)) return;
  try {
    const info = await db.execute('PRAGMA table_info(users)');
    const cols = new Set(info.rows.map((r) => String(r.name)));
    const additions: Array<[string, string]> = [
      ['theme_accent', "TEXT NOT NULL DEFAULT '#2c5ab0'"],
      ['theme_page', "TEXT NOT NULL DEFAULT '#f6f8fb'"],
      ['theme_adaptive', 'INTEGER NOT NULL DEFAULT 0'],
      ['theme_strength', 'INTEGER NOT NULL DEFAULT 22'],
      ['theme_image_color', "TEXT NOT NULL DEFAULT ''"],
    ];
    for (const [col, def] of additions) {
      if (!cols.has(col)) {
        await db.execute(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
      }
    }
    migratedClients.add(db);
  } catch (err) {
    // Allow retry if transient error
    console.warn('[db migrate] could not inspect users columns:', err instanceof Error ? err.message : err);
  }
}
