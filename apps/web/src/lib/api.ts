import type {
  CountryCode,
  FilterAST,
  PaletteId,
  SearchResponse,
  SourceHealth,
  ThemeMode,
  TitleDetail,
  TitleSummary,
  UserProfile,
  WatchStatus,
} from '@watchindex/shared';

const PROD_DEFAULT_API = 'https://watchindex-api.watchindex-api.workers.dev/api/v1';
const isBrowserLocal =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const rawApiBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim();
const API_BASE = rawApiBase
  ? rawApiBase.replace(/\/$/, '')
  : isBrowserLocal
    ? '/api/v1'
    : PROD_DEFAULT_API;

// Dev-only profile switcher header (ignored in production behind Cloudflare Zero Trust Access)
export function getActiveDevEmail(): string | null {
  try {
    return localStorage.getItem('wi_dev_email');
  } catch {
    return null;
  }
}

export function setActiveDevEmail(email: string | null) {
  try {
    if (email) localStorage.setItem('wi_dev_email', email);
    else localStorage.removeItem('wi_dev_email');
  } catch {
    // ignore storage errors
  }
}

function getOrCreateGuestProfileId(): string | null {
  try {
    let id = localStorage.getItem('wi_guest_id');
    if (!id) {
      id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('wi_guest_id', id);
    }
    return id;
  } catch {
    return null;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers ?? {});
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const devEmail = getActiveDevEmail();
  if (devEmail && isLocal) {
    headers.set('X-Dev-User-Email', devEmail);
  } else if (!isLocal) {
    const guestId = getOrCreateGuestProfileId();
    if (guestId) headers.set('X-Guest-Profile-Id', guestId);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export interface MeResponse {
  profile: UserProfile;
  household: UserProfile[];
}

export interface SourcesStatusResponse {
  snapshotVersion: string;
  totalTitles: number;
  adultIndexedCount: number;
  sources: SourceHealth[];
  syncRuns: Array<{
    runId: number;
    startedAt: string;
    finishedAt: string | null;
    triggerType: string;
    status: string;
    rowsTotal: number;
    dbSizeMb: number | null;
    notes: string;
  }>;
}

export interface HouseholdList {
  listId: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  visibility: 'shared' | 'private';
  itemCount: number;
  items: TitleSummary[];
  updatedAt: string;
}

export interface SavedShelf {
  filterId: string;
  userId: string;
  ownerName: string;
  name: string;
  description: string;
  queryAst: FilterAST;
  isPinned: boolean;
  createdAt: string;
}

export interface PersonSummary {
  personId: number;
  name: string;
  roles: string[];
  titleCount: number;
  avgRating: number | null;
  latestYear: number | null;
}

export interface PersonDetail {
  person: {
    personId: number;
    name: string;
    imdbNconst: string | null;
    tmdbPersonId: number | null;
  };
  collaborators: Array<{
    personId: number;
    name: string;
    roles: string[];
    sharedTitles: number;
  }>;
  filmography: Array<TitleSummary & { personRoles: string[] }>;
}

export interface FranchiseSummary {
  collectionId: number;
  name: string;
  titleCount: number;
  startYear: number | null;
  endYear: number | null;
  avgRating: number | null;
  totalMinutes: number;
}

export const api = {
  getMe: () => apiFetch<MeResponse>('/me'),
  patchMe: (patch: {
    displayName?: string;
    defaultCountry?: CountryCode;
    themeMode?: ThemeMode;
    colorPalette?: PaletteId;
    archivalPlatesOnly?: boolean;
  }) => apiFetch<{ profile: UserProfile }>('/me', { method: 'PATCH', body: JSON.stringify(patch) }),

  search: (payload: { filter?: Partial<FilterAST>; dsl?: string }) =>
    apiFetch<SearchResponse>('/search', { method: 'POST', body: JSON.stringify(payload) }),
  random: (filter: Partial<FilterAST>) =>
    apiFetch<{ hit: TitleSummary | null }>('/random', { method: 'POST', body: JSON.stringify({ filter }) }),
  suggest: (field: string, q: string) =>
    apiFetch<{ suggestions: Array<{ value: string; count: number }> }>(
      `/facets/${encodeURIComponent(field)}/suggest?q=${encodeURIComponent(q)}`,
    ),

  getTitle: (uid: number, country: CountryCode) =>
    apiFetch<TitleDetail>(`/titles/${uid}?country=${encodeURIComponent(country)}`),
  patchTitleState: (
    uid: number,
    patch: {
      status?: WatchStatus | null;
      rating?: number | null;
      isFavorite?: boolean;
      progressEp?: number | null;
      note?: string | null;
    },
  ) => apiFetch<{ state: unknown }>(`/me/titles/${uid}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  getPeople: (q = '', role = 'any') =>
    apiFetch<{ people: PersonSummary[] }>(`/people?q=${encodeURIComponent(q)}&role=${encodeURIComponent(role)}`),
  getPerson: (id: number, country: CountryCode) =>
    apiFetch<PersonDetail>(`/people/${id}?country=${encodeURIComponent(country)}`),

  getFranchises: () => apiFetch<{ franchises: FranchiseSummary[] }>('/franchises'),
  getFranchise: (id: number, country: CountryCode) =>
    apiFetch<{ collectionId: number; name: string; titles: TitleSummary[] }>(
      `/franchises/${id}?country=${encodeURIComponent(country)}`,
    ),

  getLists: () => apiFetch<{ lists: HouseholdList[] }>('/lists'),
  createList: (payload: { name: string; description?: string; visibility?: 'shared' | 'private'; uids?: number[] }) =>
    apiFetch<{ listId: string }>('/lists', { method: 'POST', body: JSON.stringify(payload) }),
  addToList: (listId: string, uid: number) =>
    apiFetch<{ ok: boolean }>(`/lists/${encodeURIComponent(listId)}/items`, { method: 'POST', body: JSON.stringify({ uid }) }),
  removeFromList: (listId: string, uid: number) =>
    apiFetch<{ ok: boolean }>(`/lists/${encodeURIComponent(listId)}/items/${uid}`, { method: 'DELETE' }),
  deleteList: (listId: string) =>
    apiFetch<{ ok: boolean }>(`/lists/${encodeURIComponent(listId)}`, { method: 'DELETE' }),

  getSavedFilters: () => apiFetch<{ savedFilters: SavedShelf[] }>('/saved-filters'),
  createSavedFilter: (payload: { name: string; description?: string; queryAst: FilterAST; isPinned?: boolean }) =>
    apiFetch<{ filterId: string }>('/saved-filters', { method: 'POST', body: JSON.stringify(payload) }),
  deleteSavedFilter: (id: string) =>
    apiFetch<{ ok: boolean }>(`/saved-filters/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getSourcesStatus: () => apiFetch<SourcesStatusResponse>('/sources/status'),
  triggerSync: () =>
    apiFetch<{ ok: boolean; mode: string; message?: string; workflowUrl?: string }>('/admin/sync', {
      method: 'POST',
    }),
};
