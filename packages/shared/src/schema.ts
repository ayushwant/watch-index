import { z } from 'zod';

export const CountryCodeSchema = z.enum(['IN', 'US', 'UK']);
export type CountryCode = z.infer<typeof CountryCodeSchema>;

export const ThemeModeSchema = z.enum(['dark', 'light', 'system']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const PaletteIdSchema = z.enum([
  'projector-amber',
  'sea-teal',
  'crimson-velvet',
  'cobalt-slate',
  'moss-olive',
]);
export type PaletteId = z.infer<typeof PaletteIdSchema>;

export const MediaKindSchema = z.enum([
  'movie',
  'series',
  'miniseries',
  'short',
  'tv_movie',
  'tv_special',
  'ova',
  'ona',
  'music_video',
]);
export type MediaKind = z.infer<typeof MediaKindSchema>;

export const ViewModeSchema = z.enum(['poster', 'compact', 'table']);
export type ViewMode = z.infer<typeof ViewModeSchema>;

export const SortKeySchema = z.enum([
  'weighted',
  'imdb',
  'votes',
  'gem',
  'rt',
  'anilist',
  'year_desc',
  'year_asc',
  'runtime_asc',
  'binge_asc',
  'roi',
  'added',
  'title',
]);
export type SortKey = z.infer<typeof SortKeySchema>;

export const WatchStatusSchema = z.enum(['plan', 'watching', 'watched', 'dropped']);
export type WatchStatus = z.infer<typeof WatchStatusSchema>;

export const LogicModeSchema = z.enum(['any', 'all']);
export type LogicMode = z.infer<typeof LogicModeSchema>;

export const PeopleRoleSchema = z.enum([
  'any',
  'director',
  'writer',
  'creator',
  'composer',
  'cinematographer',
  'actor',
  'voice_actor',
]);
export type PeopleRole = z.infer<typeof PeopleRoleSchema>;

export const FilterASTSchema = z.object({
  q: z.string().default(''),
  kinds: z.array(MediaKindSchema).default([]),
  excludeKinds: z.array(MediaKindSchema).default([]),
  categories: z.array(z.string()).default([]),
  excludeCategories: z.array(z.string()).default([]),
  categoryMode: LogicModeSchema.default('any'),
  statuses: z.array(z.string()).default([]),

  includeAdult: z.boolean().default(false),

  minImdb: z.number().min(0).max(10).nullable().default(null),
  maxImdb: z.number().min(0).max(10).nullable().default(null),
  minVotes: z.number().int().min(0).nullable().default(null),
  maxVotes: z.number().int().min(0).nullable().default(null),
  minTmdb: z.number().min(0).max(10).nullable().default(null),
  minAnilist: z.number().min(0).max(100).nullable().default(null),
  minRt: z.number().min(0).max(100).nullable().default(null),
  minGem: z.number().min(0).max(100).nullable().default(null),
  hiddenGemsOnly: z.boolean().default(false),
  hasCriticsScore: z.boolean().default(false),

  minYear: z.number().int().min(1890).max(2035).nullable().default(null),
  maxYear: z.number().int().min(1890).max(2035).nullable().default(null),
  minRuntime: z.number().int().min(0).max(2000).nullable().default(null),
  maxRuntime: z.number().int().min(0).max(2000).nullable().default(null),
  maxBingeHours: z.number().min(0).max(500).nullable().default(null),
  animeSeason: z.array(z.string()).default([]),

  genres: z.array(z.string()).default([]),
  excludeGenres: z.array(z.string()).default([]),
  genreMode: LogicModeSchema.default('any'),
  subgenres: z.array(z.string()).default([]),
  excludeSubgenres: z.array(z.string()).default([]),
  subgenreMode: LogicModeSchema.default('any'),
  tags: z.array(z.string()).default([]),
  excludeTags: z.array(z.string()).default([]),
  anilistMinRank: z.number().int().min(0).max(100).default(60),
  hideSpoilers: z.boolean().default(true),
  demographics: z.array(z.string()).default([]),
  sourceMaterials: z.array(z.string()).default([]),
  movements: z.array(z.string()).default([]),

  minPacing: z.number().int().min(0).max(100).nullable().default(null),
  maxPacing: z.number().int().min(0).max(100).nullable().default(null),
  minTone: z.number().int().min(0).max(100).nullable().default(null),
  maxTone: z.number().int().min(0).max(100).nullable().default(null),

  people: z.array(z.string()).default([]),
  peopleRole: PeopleRoleSchema.default('any'),
  studios: z.array(z.string()).default([]),
  networks: z.array(z.string()).default([]),

  countries: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  excludeLanguages: z.array(z.string()).default([]),
  certifications: z.array(z.string()).default([]),

  awards: z.array(z.string()).default([]),
  winnerOnly: z.boolean().default(false),
  bwOnly: z.boolean().default(false),
  standaloneOnly: z.boolean().default(false),

  providers: z.array(z.string()).default([]),
  providerMode: z.enum(['any', 'flatrate', 'free', 'rent', 'buy']).default('any'),
  country: CountryCodeSchema.default('IN'),

  watchStatus: z.enum(['all', 'unwatched', 'watched', 'watching', 'plan', 'dropped', 'favorite']).default('all'),
  unwatchedByAll: z.boolean().default(false),
  ratedMinByGroup: z.number().min(0).max(10).nullable().default(null),

  sort: SortKeySchema.default('weighted'),
  page: z.number().int().min(1).default(1),
  perPage: z.number().int().min(1).max(100).default(40),
});
export type FilterAST = z.infer<typeof FilterASTSchema>;

export const DEFAULT_FILTER: FilterAST = FilterASTSchema.parse({});

export interface UserTitleState {
  status: WatchStatus | null;
  rating: number | null;
  isFavorite: boolean;
  progressEp: number | null;
  note: string | null;
  updatedAt: string | null;
}

export interface HouseholdEntry {
  userId: string;
  displayName: string;
  email: string;
  status: WatchStatus | null;
  rating: number | null;
  isFavorite: boolean;
  progressEp: number | null;
  note: string | null;
}

export interface TitleSummary {
  uid: number;
  imdbId: string | null;
  tmdbId: number | null;
  anilistId: number | null;
  malId: number | null;
  kind: MediaKind;
  categoryTags: string[];
  isAdult: boolean;
  status: string;
  title: string;
  originalTitle: string | null;
  releaseDate: string | null;
  releaseYear: number | null;
  endYear: number | null;
  runtimeMin: number | null;
  seasonCount: number | null;
  episodeCount: number | null;
  totalBingeMin: number | null;
  imdbRating: number | null;
  imdbVotes: number;
  tmdbScore: number | null;
  anilistScore: number | null;
  anilistFavourites: number;
  malScore: number | null;
  rtScore: number | null;
  metacriticScore: number | null;
  weightedScore: number | null;
  hiddenGemScore: number | null;
  pacingScore: number | null;
  toneScore: number | null;
  originalLanguage: string | null;
  originCountries: string[];
  cert: string | null;
  genres: string[];
  subgenres: string[];
  leadCredits: string[];
  studios: string[];
  providers: Array<{ name: string; mode: string }>;
  awards: string[];
  isBw: boolean;
  collectionId: number | null;
  collectionName: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  anilistCoverUrl: string | null;
  me: UserTitleState;
  householdAvg: number | null;
  unwatchedCount: number;
  householdSize: number;
}

export interface AnimeCour {
  title: string;
  format: string;
  season: string | null;
  seasonYear: number | null;
  episodes: number | null;
  score: number | null;
  relationOrder: number;
  episodesList?: Array<{ ep: number; title: string; runtimeMin: number; airDate?: string | null }>;
}

export interface TitleDetail extends TitleSummary {
  synopsis: string | null;
  budgetUsd: number | null;
  revenueUsd: number | null;
  roiRatio: number | null;
  animeSeason: string | null;
  demographic: string | null;
  sourceMaterial: string | null;
  movements: string[];
  locations: Array<{ type: string; label: string }>;
  credits: Array<{
    personId: number;
    name: string;
    role: string;
    characterName: string | null;
    billingOrder: number;
  }>;
  tags: Array<{ label: string; tagType: string; rank: number | null; isSpoiler: boolean }>;
  allCerts: Record<string, string>;
  allProviders: Record<string, Array<{ name: string; mode: string }>>;
  awardDetails: Array<{ body: string; category: string; year: number | null; result: string }>;
  animeCours: AnimeCour[];
  household: HouseholdEntry[];
  related: TitleSummary[];
}

export interface UserProfile {
  userId: string;
  email: string;
  displayName: string;
  role: 'admin' | 'member';
  defaultCountry: CountryCode;
  themeMode: ThemeMode;
  colorPalette: PaletteId;
  archivalPlatesOnly: boolean;
}

export interface SourceHealth {
  source: string;
  label: string;
  status: 'healthy' | 'optional' | 'stale' | 'offline';
  latencyMs: number | null;
  recordCount: number;
  lastSyncAt: string | null;
  note: string;
}

export interface FacetBucket {
  value: string;
  count: number;
}

export interface SearchResponse {
  meta: {
    totalHits: number;
    page: number;
    perPage: number;
    searchMs: number;
    snapshotVersion: string;
  };
  hits: TitleSummary[];
  facets: Record<string, FacetBucket[]>;
}

export const UserPreferencesPatchSchema = z.object({
  displayName: z.string().min(1).max(60).optional(),
  defaultCountry: CountryCodeSchema.optional(),
  themeMode: ThemeModeSchema.optional(),
  colorPalette: PaletteIdSchema.optional(),
  archivalPlatesOnly: z.boolean().optional(),
});

export const TitleStatePatchSchema = z.object({
  status: WatchStatusSchema.nullable().optional(),
  rating: z.number().min(0.5).max(10).nullable().optional(),
  isFavorite: z.boolean().optional(),
  progressEp: z.number().int().min(0).max(5000).nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
});

export const CreateListSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(''),
  visibility: z.enum(['shared', 'private']).default('shared'),
  uids: z.array(z.number().int()).default([]),
});

export const CreateSavedFilterSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(240).default(''),
  queryAst: FilterASTSchema,
  isPinned: z.boolean().default(false),
});

export function normalizeMediaKind(raw: string): MediaKind {
  const k = raw.toLowerCase();
  if (k === 'movie' || k === 'film') return 'movie';
  if (k === 'series' || k === 'tv' || k === 'tvseries') return 'series';
  if (k === 'miniseries' || k === 'tvminiseries' || k === 'mini') return 'miniseries';
  if (k === 'short') return 'short';
  if (k === 'tv_movie' || k === 'tvmovie') return 'tv_movie';
  if (k === 'tv_special' || k === 'tvspecial' || k === 'special') return 'tv_special';
  if (k === 'ova') return 'ova';
  if (k === 'ona') return 'ona';
  return 'music_video';
}

export function formatRuntimeLabel(runtimeMin: number | null, episodeCount: number | null, totalBingeMin: number | null): string {
  if (episodeCount && episodeCount > 0) {
    const total = totalBingeMin ?? (runtimeMin ? runtimeMin * episodeCount : null);
    if (total) {
      const hrs = total / 60;
      const hrsStr = hrs >= 10 ? `${Math.round(hrs)}h` : `${hrs.toFixed(1).replace(/\.0$/, '')}h`;
      return `${episodeCount} eps · ${hrsStr}`;
    }
    return `${episodeCount} eps`;
  }
  if (!runtimeMin) return '—';
  if (runtimeMin < 60) return `${runtimeMin}m`;
  const h = Math.floor(runtimeMin / 60);
  const m = runtimeMin % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
