import type { Client } from '@libsql/client';
import type { UserProfile } from '@watchindex/shared';

export interface Env {
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  ADMIN_EMAILS?: string;
  GH_REPO?: string;
  GH_DISPATCH_TOKEN?: string;
  DEFAULT_COUNTRY?: string;
  PUBLIC_SHARED_MODE?: string;
  DEV_USER_EMAIL?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  SNAPSHOT_VERSION?: string;
}

export interface AppVariables {
  db: Client;
  user: UserProfile;
}
