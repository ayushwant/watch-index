import { createClient, type Client } from '@libsql/client/web';
import type { Env } from './env.js';

let cachedUrl: string | undefined;
let cachedClient: Client | null = null;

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
