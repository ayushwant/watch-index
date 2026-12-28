import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_THEME_PREFS,
  buildCatalogThemeTokens,
  isValidHexColor,
  rgbToHex,
  type CountryCode,
  type LogicMode,
  type ThemePrefs,
  type UserProfile,
} from '@watchindex/shared';
import { api } from './lib/api';

export interface FilterLogicDefaults {
  crossFilterMode: LogicMode;
  sectionJoins: Record<string, LogicMode>;
  categoryMode: LogicMode;
  genreMode: LogicMode;
  subgenreMode: LogicMode;
  providerMatchMode: LogicMode;
  countryMode: LogicMode;
  peopleMode: LogicMode;
  studioMode: LogicMode;
  networkMode: LogicMode;
  tagMode: LogicMode;
  awardMode: LogicMode;
}

export const DEFAULT_FILTER_LOGIC: FilterLogicDefaults = {
  crossFilterMode: 'all',
  sectionJoins: {},
  categoryMode: 'all',
  genreMode: 'all',
  subgenreMode: 'all',
  providerMatchMode: 'all',
  countryMode: 'all',
  peopleMode: 'all',
  studioMode: 'all',
  networkMode: 'all',
  tagMode: 'all',
  awardMode: 'all',
};

export function hasAnyOrLogic(logic: FilterLogicDefaults): boolean {
  if (logic.crossFilterMode === 'any') return true;
  if (Object.values(logic.sectionJoins).some((m) => m === 'any')) return true;
  return (
    logic.categoryMode === 'any' ||
    logic.genreMode === 'any' ||
    logic.subgenreMode === 'any' ||
    logic.providerMatchMode === 'any' ||
    logic.countryMode === 'any' ||
    logic.peopleMode === 'any' ||
    logic.studioMode === 'any' ||
    logic.networkMode === 'any' ||
    logic.tagMode === 'any' ||
    logic.awardMode === 'any'
  );
}

interface AppContextValue {
  profile: UserProfile | null;
  themePrefs: ThemePrefs;
  wallpaperImage: string;
  wallpaperError: string | null;
  country: CountryCode;
  archivalPlatesOnly: boolean;
  filterLogicDefaults: FilterLogicDefaults;
  compareIds: number[];
  toastMessage: string | null;
  updateThemePrefs: (patch: Partial<ThemePrefs>) => void;
  setWallpaperFile: (file: File) => Promise<void>;
  removeWallpaper: () => void;
  resetAppearance: () => void;
  setCountry: (country: CountryCode) => void;
  setArchivalPlatesOnly: (val: boolean) => void;
  updateFilterLogicDefaults: (patch: Partial<FilterLogicDefaults>) => void;
  resetFilterLogicDefaults: () => void;
  toggleCompare: (uid: number) => void;
  clearCompare: () => void;
  notify: (msg: string) => void;
  refreshProfile: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string): boolean {
  try {
    localStorage.setItem(key, val);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_WALLPAPER_URL = '/default-bg.jpg';
const DEFAULT_WALLPAPER_COLOR = '#188cdc';

function wallpaperStorageKey(userId: string): string {
  return `wi_wallpaper_${userId}`;
}

function resolveStoredWallpaper(raw: string | null): string {
  if (raw === 'none') return '';
  if (raw && raw.startsWith('data:image/jpeg;base64,')) return raw;
  return DEFAULT_WALLPAPER_URL;
}

function compareStorageKey(userId: string): string {
  return `wi_compare_${userId}`;
}

function themeStorageKey(userId: string): string {
  return `wi_theme_prefs_${userId}`;
}

function themeDirtyKey(userId: string): string {
  return `wi_theme_prefs_dirty_${userId}`;
}

function logicStorageKey(userId: string): string {
  return `wi_filter_logic_${userId}`;
}

function parseFilterLogic(raw: string | null): FilterLogicDefaults {
  if (!raw) return DEFAULT_FILTER_LOGIC;
  try {
    const p = JSON.parse(raw) as Partial<FilterLogicDefaults>;
    const norm = (v: unknown): LogicMode => (v === 'any' ? 'any' : 'all');
    const joins: Record<string, LogicMode> = {};
    if (p.sectionJoins && typeof p.sectionJoins === 'object') {
      for (const [k, v] of Object.entries(p.sectionJoins)) {
        if (v === 'any' || v === 'all') joins[k] = v;
      }
    }
    return {
      crossFilterMode: norm(p.crossFilterMode),
      sectionJoins: joins,
      categoryMode: norm(p.categoryMode),
      genreMode: norm(p.genreMode),
      subgenreMode: norm(p.subgenreMode),
      providerMatchMode: norm(p.providerMatchMode),
      countryMode: norm(p.countryMode),
      peopleMode: norm(p.peopleMode),
      studioMode: norm(p.studioMode),
      networkMode: norm(p.networkMode),
      tagMode: norm(p.tagMode),
      awardMode: norm(p.awardMode),
    };
  } catch {
    return DEFAULT_FILTER_LOGIC;
  }
}

function parseStoredThemePrefs(raw: string | null): ThemePrefs {
  if (!raw) return DEFAULT_THEME_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<ThemePrefs>;
    const rawStrength = typeof parsed.strength === 'number' ? parsed.strength : DEFAULT_THEME_PREFS.strength;
    return {
      accent: isValidHexColor(parsed.accent) ? parsed.accent : DEFAULT_THEME_PREFS.accent,
      page: isValidHexColor(parsed.page) ? parsed.page : DEFAULT_THEME_PREFS.page,
      adaptive: Boolean(parsed.adaptive),
      strength: Math.min(100, Math.max(0, Math.round(rawStrength))),
      imageColor: isValidHexColor(parsed.imageColor) ? parsed.imageColor : '',
    };
  } catch {
    return DEFAULT_THEME_PREFS;
  }
}

function applyThemeToDocument(prefs: ThemePrefs, wallpaperImage: string) {
  const hasWallpaper = Boolean(wallpaperImage);
  const tokens = buildCatalogThemeTokens(prefs, hasWallpaper);
  const root = document.documentElement;

  root.setAttribute('data-mode', 'light');
  root.style.setProperty('--surface', tokens.surface);
  root.style.setProperty('--surface-dim', tokens.surfaceDim);
  root.style.setProperty('--surface-low', tokens.surfaceLow);
  root.style.setProperty('--surface-container', tokens.surfaceContainer);
  root.style.setProperty('--surface-high', tokens.surfaceHigh);
  root.style.setProperty('--surface-highest', tokens.surfaceHighest);
  root.style.setProperty('--on-surface', tokens.onSurface);
  root.style.setProperty('--on-surface-variant', tokens.onSurfaceVariant);
  root.style.setProperty('--outline', tokens.outline);
  root.style.setProperty('--outline-variant', tokens.outlineVariant);
  root.style.setProperty('--primary', tokens.primary);
  root.style.setProperty('--on-primary', tokens.onPrimary);
  root.style.setProperty('--primary-text', tokens.primaryText);
  root.style.setProperty('--primary-soft', tokens.primarySoft);
  root.style.setProperty('--primary-border', tokens.primaryBorder);
  root.style.setProperty('--success', tokens.success);
  root.style.setProperty('--warning', tokens.warning);
  root.style.setProperty('--error', tokens.error);
  root.style.setProperty('--error-soft', tokens.errorSoft);
  root.style.setProperty('--error-border', tokens.errorBorder);

  const clampedStrength = Math.min(100, Math.max(0, prefs.strength));
  root.style.setProperty('--wi-wallpaper', hasWallpaper ? `url("${wallpaperImage}")` : 'none');
  root.style.setProperty('--wi-wallpaper-opacity', String(clampedStrength / 100));

  if (hasWallpaper && clampedStrength > 0) {
    root.setAttribute('data-wallpaper', 'true');
  } else {
    root.removeAttribute('data-wallpaper');
  }

  root.style.backgroundColor = tokens.surface;
  root.style.color = tokens.onSurface;
}

/**
 * Resizes uploaded background image safely in-browser and extracts its dominant chromatic tone
 * for optional palette matching.
 */
async function processWallpaperFile(file: File): Promise<{ image: string; imageColor: string }> {
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP, GIF, or AVIF image.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Choose an image under 20 MB.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const maxEdge = 1400;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');

    ctx.fillStyle = '#f6f8fb';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);

    // Sample dominant chromatic color from 48×48 thumbnail
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 48;
    sampleCanvas.height = 48;
    const sCtx = sampleCanvas.getContext('2d');
    let imageColor = DEFAULT_THEME_PREFS.accent;
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, 48, 48);
      const pixels = sCtx.getImageData(0, 0, 48, 48).data;
      const buckets = new Map<string, { weight: number; sum: [number, number, number] }>();
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const hi = Math.max(r, g, b);
        const lo = Math.min(r, g, b);
        if (hi < 35 || lo > 227) continue;
        const satWeight = 1 + (hi - lo) / 48;
        const key = `${Math.floor(r / 48)}:${Math.floor(g / 48)}:${Math.floor(b / 48)}`;
        const entry = buckets.get(key) ?? { weight: 0, sum: [0, 0, 0] };
        entry.weight += satWeight;
        entry.sum = [entry.sum[0] + r * satWeight, entry.sum[1] + g * satWeight, entry.sum[2] + b * satWeight];
        buckets.set(key, entry);
      }
      const winner = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
      if (winner && winner.weight > 0) {
        imageColor = rgbToHex([
          winner.sum[0] / winner.weight,
          winner.sum[1] / winner.weight,
          winner.sum[2] / winner.weight,
        ]);
      }
    }

    return { image: dataUrl, imageColor };
  } finally {
    bitmap.close();
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [themePrefs, setThemePrefs] = useState<ThemePrefs>(() =>
    parseStoredThemePrefs(safeGet('wi_last_theme_prefs')),
  );
  const [wallpaperImage, setWallpaperImage] = useState<string>(() =>
    safeGet('wi_last_wallpaper_disabled') === '1' ? '' : DEFAULT_WALLPAPER_URL,
  );
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const [country, setCountryState] = useState<CountryCode>(() => {
    const saved = safeGet('wi_country');
    return saved === 'US' || saved === 'UK' ? saved : 'IN';
  });
  const [archivalPlatesOnly, setArchivalPlatesOnlyState] = useState<boolean>(
    () => safeGet('wi_archival_only') === '1',
  );
  const [filterLogicDefaults, setFilterLogicDefaults] = useState<FilterLogicDefaults>(() =>
    parseFilterLogic(safeGet('wi_last_filter_logic')),
  );
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const patchTimerRef = useRef<number | null>(null);
  const pendingThemeRef = useRef<ThemePrefs | null>(null);
  const userIdRef = useRef<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Push live theme + wallpaper CSS tokens immediately
  useEffect(() => {
    applyThemeToDocument(themePrefs, wallpaperImage);
  }, [themePrefs, wallpaperImage]);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await api.getMe();
      const p = data.profile;
      userIdRef.current = p.userId;
      setProfile(p);
      setCountryState(p.defaultCountry);
      setArchivalPlatesOnlyState(p.archivalPlatesOnly);

      const storedWp = safeGet(wallpaperStorageKey(p.userId));
      const safeWp = resolveStoredWallpaper(storedWp);
      setWallpaperImage(safeWp);
      safeSet('wi_last_wallpaper_disabled', safeWp ? '0' : '1');

      const serverPrefs: ThemePrefs = {
        accent: p.themePrefs?.accent ?? DEFAULT_THEME_PREFS.accent,
        page: p.themePrefs?.page ?? DEFAULT_THEME_PREFS.page,
        adaptive: Boolean(p.themePrefs?.adaptive && safeWp),
        strength:
          typeof p.themePrefs?.strength === 'number'
            ? Math.min(100, Math.max(0, Math.round(p.themePrefs.strength)))
            : DEFAULT_THEME_PREFS.strength,
        imageColor: p.themePrefs?.imageColor ?? '',
      };

      // If an earlier change was saved locally right before a reload (before debounce completed),
      // keep the local preferences and flush them back to the server.
      const hasDirtyLocal = safeGet(themeDirtyKey(p.userId)) === '1';
      const localRaw = safeGet(themeStorageKey(p.userId));
      let prefs = serverPrefs;
      if (hasDirtyLocal && localRaw) {
        const localPrefs = parseStoredThemePrefs(localRaw);
        prefs = {
          ...localPrefs,
          adaptive: Boolean(localPrefs.adaptive && safeWp),
          imageColor:
            localPrefs.imageColor || (safeWp === DEFAULT_WALLPAPER_URL ? DEFAULT_WALLPAPER_COLOR : ''),
        };
        void api
          .patchMe({ themePrefs: prefs })
          .then(() => {
            if (!pendingThemeRef.current) safeRemove(themeDirtyKey(p.userId));
          })
          .catch(() => {});
      } else if (safeWp === DEFAULT_WALLPAPER_URL && !prefs.imageColor) {
        prefs = { ...prefs, imageColor: DEFAULT_WALLPAPER_COLOR };
      }

      setThemePrefs(prefs);
      safeSet(themeStorageKey(p.userId), JSON.stringify(prefs));
      safeSet('wi_last_theme_prefs', JSON.stringify(prefs));
      safeSet('wi_country', p.defaultCountry);
      safeSet('wi_archival_only', p.archivalPlatesOnly ? '1' : '0');

      try {
        const savedCmp = JSON.parse(safeGet(compareStorageKey(p.userId)) || '[]');
        setCompareIds(Array.isArray(savedCmp) ? savedCmp.filter((n) => typeof n === 'number').slice(0, 4) : []);
      } catch {
        setCompareIds([]);
      }

      const storedLogic = safeGet(logicStorageKey(p.userId));
      if (storedLogic) {
        const parsed = parseFilterLogic(storedLogic);
        setFilterLogicDefaults(parsed);
        safeSet('wi_last_filter_logic', JSON.stringify(parsed));
      }
    } catch {
      // Keep local appearance tokens active if API is momentarily unavailable
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const flushThemePatch = useCallback(() => {
    const pending = pendingThemeRef.current;
    if (!pending) return;
    if (patchTimerRef.current) {
      window.clearTimeout(patchTimerRef.current);
      patchTimerRef.current = null;
    }
    const uid = userIdRef.current;
    pendingThemeRef.current = null;
    void api
      .patchMe({ themePrefs: pending })
      .then(() => {
        if (uid && !pendingThemeRef.current) safeRemove(themeDirtyKey(uid));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onPageHide = () => flushThemePatch();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (patchTimerRef.current) window.clearTimeout(patchTimerRef.current);
    };
  }, [flushThemePatch]);

  const persistThemePatch = useCallback((next: ThemePrefs) => {
    const uid = userIdRef.current;
    if (uid) {
      safeSet(themeStorageKey(uid), JSON.stringify(next));
      safeSet(themeDirtyKey(uid), '1');
    }
    safeSet('wi_last_theme_prefs', JSON.stringify(next));
    pendingThemeRef.current = next;

    // Debounce rapid slider / color-picker drags so Turso writes stay clean and fast
    if (patchTimerRef.current) window.clearTimeout(patchTimerRef.current);
    patchTimerRef.current = window.setTimeout(() => {
      flushThemePatch();
    }, 180);
  }, [flushThemePatch]);

  const updateThemePrefs = useCallback(
    (patch: Partial<ThemePrefs>) => {
      setWallpaperError(null);
      setThemePrefs((prev) => {
        const nextAdaptive = patch.adaptive !== undefined ? patch.adaptive : prev.adaptive;
        const nextImageColor =
          patch.imageColor !== undefined
            ? isValidHexColor(patch.imageColor) || patch.imageColor === ''
              ? patch.imageColor
              : prev.imageColor
            : prev.imageColor ||
              (nextAdaptive && wallpaperImage === DEFAULT_WALLPAPER_URL ? DEFAULT_WALLPAPER_COLOR : '');
        const next: ThemePrefs = {
          accent: isValidHexColor(patch.accent) ? patch.accent : prev.accent,
          page: isValidHexColor(patch.page) ? patch.page : prev.page,
          adaptive: nextAdaptive,
          strength:
            patch.strength !== undefined
              ? Math.min(100, Math.max(0, Math.round(patch.strength)))
              : prev.strength,
          imageColor: nextImageColor,
        };
        persistThemePatch(next);
        return next;
      });
    },
    [persistThemePatch, wallpaperImage],
  );

  const setWallpaperFile = useCallback(
    async (file: File) => {
      setWallpaperError(null);
      const { image, imageColor } = await processWallpaperFile(file);
      const uid = userIdRef.current;
      if (uid) {
        const saved = safeSet(wallpaperStorageKey(uid), image);
        if (!saved) {
          setWallpaperError('This browser could not store the image (storage limit reached). It still applies for this session.');
        }
      }
      safeSet('wi_last_wallpaper_disabled', '0');
      setWallpaperImage(image);
      setThemePrefs((prev) => {
        const next: ThemePrefs = { ...prev, imageColor };
        persistThemePatch(next);
        return next;
      });
    },
    [persistThemePatch],
  );

  const removeWallpaper = useCallback(() => {
    setWallpaperError(null);
    const uid = userIdRef.current;
    if (uid) safeSet(wallpaperStorageKey(uid), 'none');
    safeSet('wi_last_wallpaper_disabled', '1');
    setWallpaperImage('');
    setThemePrefs((prev) => {
      const next: ThemePrefs = { ...prev, imageColor: '', adaptive: false };
      persistThemePatch(next);
      return next;
    });
  }, [persistThemePatch]);

  const resetAppearance = useCallback(() => {
    setWallpaperError(null);
    const uid = userIdRef.current;
    if (uid) safeRemove(wallpaperStorageKey(uid));
    safeSet('wi_last_wallpaper_disabled', '0');
    setWallpaperImage(DEFAULT_WALLPAPER_URL);
    const resetPrefs: ThemePrefs = { ...DEFAULT_THEME_PREFS, imageColor: DEFAULT_WALLPAPER_COLOR };
    setThemePrefs(resetPrefs);
    persistThemePatch(resetPrefs);
    notify('Appearance reset to Catalog blue.');
  }, [persistThemePatch, notify]);

  const setCountry = useCallback(
    (next: CountryCode) => {
      setCountryState(next);
      safeSet('wi_country', next);
      void api.patchMe({ defaultCountry: next }).catch(() => {});
      notify(`Availability region switched to ${next}`);
    },
    [notify],
  );

  const setArchivalPlatesOnly = useCallback((val: boolean) => {
    setArchivalPlatesOnlyState(val);
    safeSet('wi_archival_only', val ? '1' : '0');
    void api.patchMe({ archivalPlatesOnly: val }).catch(() => {});
  }, []);

  const updateFilterLogicDefaults = useCallback((patch: Partial<FilterLogicDefaults>) => {
    setFilterLogicDefaults((prev) => {
      const next: FilterLogicDefaults = {
        ...prev,
        ...patch,
        sectionJoins: patch.sectionJoins !== undefined ? patch.sectionJoins : prev.sectionJoins,
      };
      const uid = userIdRef.current;
      const serialized = JSON.stringify(next);
      if (uid) safeSet(logicStorageKey(uid), serialized);
      safeSet('wi_last_filter_logic', serialized);
      return next;
    });
  }, []);

  const resetFilterLogicDefaults = useCallback(() => {
    const uid = userIdRef.current;
    const serialized = JSON.stringify(DEFAULT_FILTER_LOGIC);
    if (uid) safeSet(logicStorageKey(uid), serialized);
    safeSet('wi_last_filter_logic', serialized);
    setFilterLogicDefaults(DEFAULT_FILTER_LOGIC);
    notify('Filter logic reset to AND everywhere.');
  }, [notify]);

  const toggleCompare = useCallback(
    (uid: number) => {
      setCompareIds((prev) => {
        const exists = prev.includes(uid);
        let next: number[];
        if (exists) {
          next = prev.filter((id) => id !== uid);
        } else if (prev.length >= 4) {
          notify('Compare shortlist holds up to 4 titles.');
          return prev;
        } else {
          next = [...prev, uid];
          notify('Added to Compare shortlist.');
        }
        const ownerId = userIdRef.current;
        if (ownerId) safeSet(compareStorageKey(ownerId), JSON.stringify(next));
        return next;
      });
    },
    [notify],
  );

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    const ownerId = userIdRef.current;
    if (ownerId) safeSet(compareStorageKey(ownerId), '[]');
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      profile,
      themePrefs,
      wallpaperImage,
      wallpaperError,
      country,
      archivalPlatesOnly,
      filterLogicDefaults,
      compareIds,
      toastMessage,
      updateThemePrefs,
      setWallpaperFile,
      removeWallpaper,
      resetAppearance,
      setCountry,
      setArchivalPlatesOnly,
      updateFilterLogicDefaults,
      resetFilterLogicDefaults,
      toggleCompare,
      clearCompare,
      notify,
      refreshProfile,
    }),
    [
      profile,
      themePrefs,
      wallpaperImage,
      wallpaperError,
      country,
      archivalPlatesOnly,
      filterLogicDefaults,
      compareIds,
      toastMessage,
      updateThemePrefs,
      setWallpaperFile,
      removeWallpaper,
      resetAppearance,
      setCountry,
      setArchivalPlatesOnly,
      updateFilterLogicDefaults,
      resetFilterLogicDefaults,
      toggleCompare,
      clearCompare,
      notify,
      refreshProfile,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
