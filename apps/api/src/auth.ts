import type { Client } from '@libsql/client';
import {
  CountryCodeSchema,
  PaletteIdSchema,
  ThemeModeSchema,
  type UserProfile,
} from '@watchindex/shared';
import type { Env } from './env.js';

function slugIdFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'member';
  return `u_${local.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'member'}`;
}

function defaultNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Member';
  const cleaned = local.replace(/[._-]+/g, ' ').trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Member';
}

function isAdminEmail(email: string, env: Env): boolean {
  const list = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase()) || email.toLowerCase() === 'maya@watchindex.local';
}

export function rowToUserProfile(row: Record<string, unknown>): UserProfile {
  const countryParsed = CountryCodeSchema.safeParse(String(row.default_country ?? 'IN'));
  const modeParsed = ThemeModeSchema.safeParse(String(row.theme_mode ?? 'dark'));
  const paletteParsed = PaletteIdSchema.safeParse(String(row.color_palette ?? 'projector-amber'));
  return {
    userId: String(row.user_id),
    email: String(row.email),
    displayName: String(row.display_name),
    role: String(row.role) === 'admin' ? 'admin' : 'member',
    defaultCountry: countryParsed.success ? countryParsed.data : 'IN',
    themeMode: modeParsed.success ? modeParsed.data : 'dark',
    colorPalette: paletteParsed.success ? paletteParsed.data : 'projector-amber',
    archivalPlatesOnly: Number(row.archival_plates_only ?? 0) === 1,
  };
}

/**
 * Resolves the authenticated household user via Cloudflare Zero Trust Access header.
 * Falls back to DEV_USER_EMAIL strictly for local development hosts.
 */
export async function resolveHouseholdUser(
  db: Client,
  headers: Headers,
  requestUrl: string,
  env: Env,
): Promise<UserProfile> {
  const accessEmail = headers.get('cf-access-authenticated-user-email')?.trim().toLowerCase();
  const host = new URL(requestUrl).hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  const devOverride = isLocal ? headers.get('x-dev-user-email')?.trim().toLowerCase() : undefined;
  const fallbackDev = isLocal ? (env.DEV_USER_EMAIL ?? 'maya@watchindex.local').toLowerCase() : undefined;

  const email = accessEmail || devOverride || fallbackDev;
  if (!email) {
    throw new Error('UNAUTHENTICATED');
  }

  const existing = await db.execute({
    sql: 'SELECT user_id, email, display_name, role, default_country, theme_mode, color_palette, archival_plates_only FROM users WHERE LOWER(email) = ? LIMIT 1',
    args: [email],
  });

  if (existing.rows.length > 0) {
    return rowToUserProfile(existing.rows[0] as unknown as Record<string, unknown>);
  }

  // First-time invited household member: create their profile with Screening Room defaults
  const userId = slugIdFromEmail(email);
  const displayName = defaultNameFromEmail(email);
  const role = isAdminEmail(email, env) ? 'admin' : 'member';
  const defaultCountry = CountryCodeSchema.safeParse(env.DEFAULT_COUNTRY ?? 'IN').success
    ? (env.DEFAULT_COUNTRY ?? 'IN')
    : 'IN';

  await db.execute({
    sql: `INSERT OR IGNORE INTO users (user_id, email, display_name, role, default_country, theme_mode, color_palette, archival_plates_only)
          VALUES (?, ?, ?, ?, ?, 'dark', 'projector-amber', 0)`,
    args: [userId, email, displayName, role, defaultCountry],
  });

  const created = await db.execute({
    sql: 'SELECT user_id, email, display_name, role, default_country, theme_mode, color_palette, archival_plates_only FROM users WHERE LOWER(email) = ? LIMIT 1',
    args: [email],
  });
  return rowToUserProfile(created.rows[0] as unknown as Record<string, unknown>);
}
