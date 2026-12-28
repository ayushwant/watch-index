import type { ThemePrefs } from './schema.js';

export interface CatalogPalettePreset {
  id: string;
  name: string;
  accent: string;
  page: string;
}

export interface ResolvedThemeTokens {
  surface: string;
  surfaceDim: string;
  surfaceLow: string;
  surfaceContainer: string;
  surfaceHigh: string;
  surfaceHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  primary: string;
  onPrimary: string;
  primaryText: string;
  primarySoft: string;
  primaryBorder: string;
  success: string;
  warning: string;
  error: string;
  errorSoft: string;
  errorBorder: string;
}

export const CATALOG_PALETTES: CatalogPalettePreset[] = [
  { id: 'catalog-blue', name: 'Catalog blue', accent: '#2c5ab0', page: '#f6f8fb' },
  { id: 'indigo', name: 'Indigo', accent: '#5750bd', page: '#f7f6fc' },
  { id: 'forest', name: 'Forest', accent: '#286951', page: '#f3f8f5' },
  { id: 'clay', name: 'Clay', accent: '#a44837', page: '#fbf5f1' },
];

export const DEFAULT_THEME_PREFS: ThemePrefs = {
  accent: CATALOG_PALETTES[0].accent,
  page: CATALOG_PALETTES[0].page,
  adaptive: false,
  strength: 22,
  imageColor: '',
};

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function mixHex(hexA: string, hexB: string, ratio: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratio));
  return rgbToHex([
    a[0] * (1 - t) + b[0] * t,
    a[1] * (1 - t) + b[1] * t,
    a[2] * (1 - t) + b[2] * t,
  ]);
}

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
}

/**
 * Ensures accent colors always meet crisp readability against white buttons/panels (>= 5.2:1).
 */
export function ensureReadableAccent(hex: string): string {
  let candidate = isValidHexColor(hex) ? hex : DEFAULT_THEME_PREFS.accent;
  for (let i = 0; i < 24; i++) {
    if (contrastRatio('#ffffff', candidate) >= 5.2) return candidate;
    candidate = mixHex(candidate, '#102036', 0.09);
  }
  return '#102036';
}

/**
 * Keeps custom page colors bright and airy enough for crisp dark ink legibility.
 */
export function ensureLightPage(hex: string): string {
  let candidate = isValidHexColor(hex) ? hex : DEFAULT_THEME_PREFS.page;
  for (let i = 0; i < 16; i++) {
    if (relativeLuminance(candidate) >= 0.82) return candidate;
    candidate = mixHex(candidate, '#ffffff', 0.2);
  }
  return '#f6f8fb';
}

/**
 * Derives the full Catalog design token set from user ThemePrefs.
 * When `adaptive` is true and a wallpaper `imageColor` is available,
 * the accent and subtle page tint match the uploaded image.
 */
export function buildCatalogThemeTokens(
  prefs: Pick<ThemePrefs, 'accent' | 'page' | 'adaptive' | 'imageColor'>,
  hasWallpaper: boolean,
): ResolvedThemeTokens {
  const useImage = Boolean(prefs.adaptive && hasWallpaper && isValidHexColor(prefs.imageColor));
  const primary = ensureReadableAccent(useImage ? prefs.imageColor : prefs.accent);
  const pageRaw = useImage ? mixHex(prefs.imageColor, '#ffffff', 0.94) : prefs.page;
  const surface = ensureLightPage(pageRaw);

  return {
    surface,
    surfaceDim: '#ffffff',
    surfaceLow: '#ffffff',
    surfaceContainer: mixHex(surface, primary, 0.035),
    surfaceHigh: mixHex(surface, primary, 0.075),
    surfaceHighest: mixHex(surface, primary, 0.14),
    onSurface: '#1a2a43',
    onSurfaceVariant: '#53647b',
    outline: '#9cabc1',
    outlineVariant: mixHex(surface, '#586d8e', 0.16),
    primary,
    onPrimary: '#ffffff',
    primaryText: primary,
    primarySoft: mixHex('#ffffff', primary, 0.105),
    primaryBorder: mixHex('#ffffff', primary, 0.34),
    success: '#197451',
    warning: '#95621c',
    error: '#a72d40',
    errorSoft: '#fceef0',
    errorBorder: '#e6b5bc',
  };
}
