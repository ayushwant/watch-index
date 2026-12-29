import type {
  CountryCode,
  FilterAST,
  SearchResponse,
  SourceHealth,
  ThemePrefs,
  TitleCardSummary,
  TitleDetail,
  TitleSummary,
  UserProfile,
  WatchStatus,
} from '@watchindex/shared';

const rawApiBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim();
// Uses same-origin /api/v1 in both local dev (Vite proxy) and production (Cloudflare Pages Functions proxy)
// to avoid CORS preflights and *.workers.dev ISP blocks.
const API_BASE = rawApiBase ? rawApiBase.replace(/\/$/, '') : '/api/v1';
const REQUEST_TIMEOUT_MS = 15000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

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

function mergeAbortSignals(external?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(
    () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
    REQUEST_TIMEOUT_MS,
  );
  const onExternalAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    },
  };
}

async function apiFetch<T>(path: string, init?: RequestInit, opts?: { retry?: boolean }): Promise<T> {
  const headers = new Headers(init?.headers ?? {});
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (!isLocal) {
    const guestId = getOrCreateGuestProfileId();
    if (guestId) headers.set('X-Guest-Profile-Id', guestId);
  }

  const method = (init?.method ?? 'GET').toUpperCase();
  const canRetry = opts?.retry ?? (method === 'GET' || method === 'HEAD');
  const maxAttempts = canRetry ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    init?.signal?.throwIfAborted();
    const { signal, cleanup } = mergeAbortSignals(init?.signal ?? undefined);
    try {
      const res = await fetch(`${API_BASE}${path}`, { ...init, headers, signal });
      if (!res.ok) {
        if (attempt < maxAttempts && RETRYABLE_STATUSES.has(res.status) && !init?.signal?.aborted) {
          void res.body?.cancel().catch(() => {});
          await new Promise((r) => globalThis.setTimeout(r, 350));
          continue;
        }
        const body = await res.json().catch(() => ({}));
        signal.throwIfAborted();
        throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
      }
      return (await res.json()) as T;
    } catch (err) {
      const isCallerAbort = Boolean(init?.signal?.aborted);
      if (isCallerAbort) throw err;
      const timedOut = signal.reason instanceof DOMException && signal.reason.name === 'TimeoutError';
      const isTransient = timedOut || err instanceof TypeError;
      if (attempt < maxAttempts && isTransient) {
        await new Promise((r) => globalThis.setTimeout(r, 350));
        continue;
      }
      throw timedOut ? signal.reason : err;
    } finally {
      cleanup();
    }
  }
  throw new Error('Request failed');
}

export interface MeResponse {
  profile: UserProfile;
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

export interface PersonalList {
  listId: string;
  ownerId: string;
  name: string;
  description: string;
  itemCount: number;
  items: TitleSummary[];
  updatedAt: string;
}

export interface SavedShelf {
  filterId: string;
  userId: string;
  name: string;
  description: string;
  queryAst: FilterAST;
  isPinned: boolean;
  createdAt: string;
  count: number;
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
    archivalPlatesOnly?: boolean;
    themePrefs?: Partial<ThemePrefs>;
  }) => apiFetch<{ profile: UserProfile }>('/me', { method: 'PATCH', body: JSON.stringify(patch) }),

  search: (
    payload: { filter?: Partial<FilterAST>; dsl?: string; includeFacets?: boolean; facetKeys?: string[] },
    options?: { signal?: AbortSignal },
  ) =>
    apiFetch<SearchResponse>(
      '/search',
      { method: 'POST', body: JSON.stringify(payload), signal: options?.signal },
      { retry: true },
    ),
  searchCards: (dsl: string, country: CountryCode, signal: AbortSignal) =>
    apiFetch<{ hits: TitleCardSummary[] }>('/search', {
      method: 'POST',
      body: JSON.stringify({ dsl, filter: { country, sort: 'weighted', perPage: 10 }, view: 'cards' }),
      signal,
    }, { retry: true }),
  random: (filter: Partial<FilterAST>) =>
    apiFetch<{ hit: TitleSummary | null }>(
      '/random',
      { method: 'POST', body: JSON.stringify({ filter }) },
      { retry: true },
    ),
  suggest: (field: string, q: string) =>
    apiFetch<{ suggestions: Array<{ value: string; count: number }> }>(
      `/facets/${encodeURIComponent(field)}/suggest?q=${encodeURIComponent(q)}`,
    ),

  getTitle: (uid: number, country: CountryCode, signal?: AbortSignal) =>
    apiFetch<TitleDetail>(`/titles/${uid}?country=${encodeURIComponent(country)}`, { signal }),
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

  getLists: () => apiFetch<{ lists: PersonalList[] }>('/lists'),
  createList: (payload: { name: string; description?: string; uids?: number[] }) =>
    apiFetch<{ listId: string }>('/lists', { method: 'POST', body: JSON.stringify(payload) }),
  addToList: (listId: string, uid: number) =>
    apiFetch<{ ok: boolean }>(`/lists/${encodeURIComponent(listId)}/items`, {
      method: 'POST',
      body: JSON.stringify({ uid }),
    }),
  removeFromList: (listId: string, uid: number) =>
    apiFetch<{ ok: boolean }>(`/lists/${encodeURIComponent(listId)}/items/${uid}`, { method: 'DELETE' }),
  deleteList: (listId: string) =>
    apiFetch<{ ok: boolean }>(`/lists/${encodeURIComponent(listId)}`, { method: 'DELETE' }),

  getSavedFilters: (signal?: AbortSignal) => apiFetch<{ savedFilters: SavedShelf[] }>('/saved-filters', { signal }),
  getSavedFilter: (id: string) =>
    apiFetch<{ savedFilter: SavedShelf }>(`/saved-filters/${encodeURIComponent(id)}`),
  createSavedFilter: (payload: { name: string; description?: string; queryAst: FilterAST; isPinned?: boolean }) =>
    apiFetch<{ filterId: string }>('/saved-filters', { method: 'POST', body: JSON.stringify(payload) }),
  updateSavedFilter: (
    id: string,
    payload: { name?: string; description?: string; queryAst?: FilterAST; isPinned?: boolean },
  ) =>
    apiFetch<{ ok: boolean; filterId: string }>(`/saved-filters/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSavedFilter: (id: string) =>
    apiFetch<{ ok: boolean }>(`/saved-filters/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getSourcesStatus: () => apiFetch<SourcesStatusResponse>('/sources/status'),
  triggerSync: () =>
    apiFetch<{ ok: boolean; mode: string; message?: string; workflowUrl?: string }>('/admin/sync', {
      method: 'POST',
    }),
};
