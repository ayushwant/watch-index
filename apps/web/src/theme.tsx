import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  PALETTES,
  resolvePolarity,
  resolveThemeTokens,
  type CountryCode,
  type PaletteId,
  type ThemeMode,
  type UserProfile,
} from '@watchindex/shared';
import { api, setActiveDevEmail } from './lib/api';

interface AppContextValue {
  profile: UserProfile | null;
  household: UserProfile[];
  themeMode: ThemeMode;
  resolvedPolarity: 'dark' | 'light';
  colorPalette: PaletteId;
  country: CountryCode;
  archivalPlatesOnly: boolean;
  compareIds: number[];
  toastMessage: string | null;
  setThemeMode: (mode: ThemeMode) => void;
  setColorPalette: (palette: PaletteId) => void;
  setCountry: (country: CountryCode) => void;
  setArchivalPlatesOnly: (val: boolean) => void;
  toggleCompare: (uid: number) => void;
  clearCompare: () => void;
  switchDevProfile: (email: string) => Promise<void>;
  notify: (msg: string) => void;
  refreshProfile: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyCssTokens(polarity: 'dark' | 'light', paletteId: PaletteId) {
  const tokens = resolveThemeTokens(polarity, paletteId);
  const root = document.documentElement;
  root.setAttribute('data-mode', polarity);
  root.setAttribute('data-palette', paletteId);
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
  root.style.setProperty('--success', tokens.success);
  root.style.setProperty('--warning', tokens.warning);
  root.style.setProperty('--error', tokens.error);
  root.style.setProperty('--error-soft', tokens.errorSoft);
  root.style.backgroundColor = tokens.surface;
  root.style.color = tokens.onSurface;
}

function readStored<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T) || fallback;
  } catch {
    return fallback;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [household, setHousehold] = useState<UserProfile[]>([]);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => readStored<ThemeMode>('wi_theme_mode', 'dark'));
  const [colorPalette, setColorPaletteState] = useState<PaletteId>(() => {
    const raw = readStored<string>('wi_color_palette', 'projector-amber');
    return raw in PALETTES ? (raw as PaletteId) : 'projector-amber';
  });
  const [country, setCountryState] = useState<CountryCode>(() => readStored<CountryCode>('wi_country', 'IN'));
  const [archivalPlatesOnly, setArchivalPlatesOnlyState] = useState<boolean>(() => readStored<string>('wi_archival_only', '0') === '1');
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true,
  );
  const [compareIds, setCompareIds] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('wi_compare') || '[]');
      return Array.isArray(saved) ? saved.filter((n) => typeof n === 'number').slice(0, 4) : [];
    } catch {
      return [];
    }
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Track OS color scheme changes live when mode is "system"
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedPolarity = useMemo(
    () => resolvePolarity(themeMode, systemPrefersDark),
    [themeMode, systemPrefersDark],
  );

  // Immediately push resolved CSS tokens onto :root
  useEffect(() => {
    applyCssTokens(resolvedPolarity, colorPalette);
  }, [resolvedPolarity, colorPalette]);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await api.getMe();
      setProfile(data.profile);
      setHousehold(data.household);
      setThemeModeState(data.profile.themeMode);
      setColorPaletteState(data.profile.colorPalette);
      setCountryState(data.profile.defaultCountry);
      setArchivalPlatesOnlyState(data.profile.archivalPlatesOnly);
      try {
        localStorage.setItem('wi_theme_mode', data.profile.themeMode);
        localStorage.setItem('wi_color_palette', data.profile.colorPalette);
        localStorage.setItem('wi_country', data.profile.defaultCountry);
        localStorage.setItem('wi_archival_only', data.profile.archivalPlatesOnly ? '1' : '0');
      } catch {
        // ignore
      }
    } catch {
      // Allow graceful local rendering when API is momentarily offline
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const setThemeMode = useCallback(
    (mode: ThemeMode) => {
      setThemeModeState(mode);
      try {
        localStorage.setItem('wi_theme_mode', mode);
      } catch {}
      void api.patchMe({ themeMode: mode }).catch(() => {});
    },
    [],
  );

  const setColorPalette = useCallback(
    (palette: PaletteId) => {
      setColorPaletteState(palette);
      try {
        localStorage.setItem('wi_color_palette', palette);
      } catch {}
      void api.patchMe({ colorPalette: palette }).catch(() => {});
    },
    [],
  );

  const setCountry = useCallback(
    (next: CountryCode) => {
      setCountryState(next);
      try {
        localStorage.setItem('wi_country', next);
      } catch {}
      void api.patchMe({ defaultCountry: next }).catch(() => {});
      notify(`Availability region switched to ${next}`);
    },
    [notify],
  );

  const setArchivalPlatesOnly = useCallback(
    (val: boolean) => {
      setArchivalPlatesOnlyState(val);
      try {
        localStorage.setItem('wi_archival_only', val ? '1' : '0');
      } catch {}
      void api.patchMe({ archivalPlatesOnly: val }).catch(() => {});
    },
    [],
  );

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
        try {
          localStorage.setItem('wi_compare', JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [notify],
  );

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    try {
      localStorage.setItem('wi_compare', '[]');
    } catch {}
  }, []);

  const switchDevProfile = useCallback(
    async (email: string) => {
      setActiveDevEmail(email);
      await refreshProfile();
      notify(`Switched local profile to ${email.split('@')[0]}`);
    },
    [refreshProfile, notify],
  );

  const value: AppContextValue = {
    profile,
    household,
    themeMode,
    resolvedPolarity,
    colorPalette,
    country,
    archivalPlatesOnly,
    compareIds,
    toastMessage,
    setThemeMode,
    setColorPalette,
    setCountry,
    setArchivalPlatesOnly,
    toggleCompare,
    clearCompare,
    switchDevProfile,
    notify,
    refreshProfile,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
