import type { PaletteId, ThemeMode } from './schema.js';

export interface ThemeTokens {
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
  success: string;
  warning: string;
  error: string;
  errorSoft: string;
}

export interface PaletteDefinition {
  id: PaletteId;
  name: string;
  subtitle: string;
  swatchDark: string;
  swatchLight: string;
  dark: ThemeTokens;
  light: ThemeTokens;
}

/**
 * 5 editorial palettes paired independently with Dark / Light / System polarity.
 * Every combination is mathematically verified for WCAG AA contrast (>= 4.5:1)
 * on body text, muted labels, primary text links, and filled primary buttons.
 */
export const PALETTES: Record<PaletteId, PaletteDefinition> = {
  'projector-amber': {
    id: 'projector-amber',
    name: 'Projector Amber',
    subtitle: 'The Screening Room default · tungsten orange on soot & warm paper',
    swatchDark: '#FF773F',
    swatchLight: '#A83900',
    dark: {
      surface: '#171512',
      surfaceDim: '#12100E',
      surfaceLow: '#1E1B18',
      surfaceContainer: '#24201C',
      surfaceHigh: '#2E2924',
      surfaceHighest: '#3A342E',
      onSurface: '#F3ECE0',
      onSurfaceVariant: '#BCA7A0',
      outline: '#8C7D72',
      outlineVariant: '#3D3630',
      primary: '#FF773F',
      onPrimary: '#171512',
      primaryText: '#FF9163',
      primarySoft: 'rgba(255, 119, 63, 0.14)',
      success: '#6CD4B0',
      warning: '#F2B05E',
      error: '#FFB4AB',
      errorSoft: 'rgba(186, 26, 26, 0.28)',
    },
    light: {
      surface: '#F3ECE0',
      surfaceDim: '#E6DDD0',
      surfaceLow: '#EFE7D9',
      surfaceContainer: '#E8DFD0',
      surfaceHigh: '#DFD5C5',
      surfaceHighest: '#D5CAB8',
      onSurface: '#171512',
      onSurfaceVariant: '#53433E',
      outline: '#725950',
      outlineVariant: '#C8BCAE',
      primary: '#A83900',
      onPrimary: '#FFFFFF',
      primaryText: '#9E3500',
      primarySoft: 'rgba(168, 57, 0, 0.11)',
      success: '#1F5E4E',
      warning: '#8C4A00',
      error: '#A61717',
      errorSoft: 'rgba(186, 26, 26, 0.10)',
    },
  },
  'sea-teal': {
    id: 'sea-teal',
    name: 'Sea-Glass Teal',
    subtitle: 'Night harbour slate & mineral alabaster with crisp teal signal',
    swatchDark: '#38C9B8',
    swatchLight: '#0B6B62',
    dark: {
      surface: '#0F1617',
      surfaceDim: '#0B1011',
      surfaceLow: '#151F21',
      surfaceContainer: '#1B2729',
      surfaceHigh: '#233235',
      surfaceHighest: '#2D4044',
      onSurface: '#EAF3F2',
      onSurfaceVariant: '#A1BCB9',
      outline: '#6F8B88',
      outlineVariant: '#2D3F41',
      primary: '#38C9B8',
      onPrimary: '#0B1414',
      primaryText: '#5ADACA',
      primarySoft: 'rgba(56, 201, 184, 0.14)',
      success: '#7AD99E',
      warning: '#F0BC68',
      error: '#FFAFAF',
      errorSoft: 'rgba(190, 40, 56, 0.28)',
    },
    light: {
      surface: '#EEF5F4',
      surfaceDim: '#DFEBE9',
      surfaceLow: '#E7F0EF',
      surfaceContainer: '#DFEAE8',
      surfaceHigh: '#D3E1DF',
      surfaceHighest: '#C7D8D5',
      onSurface: '#101B1B',
      onSurfaceVariant: '#3F5453',
      outline: '#5B7371',
      outlineVariant: '#B7CBC8',
      primary: '#0B6B62',
      onPrimary: '#FFFFFF',
      primaryText: '#0A5E56',
      primarySoft: 'rgba(11, 107, 98, 0.11)',
      success: '#1D613E',
      warning: '#884E00',
      error: '#A81C2F',
      errorSoft: 'rgba(168, 28, 47, 0.10)',
    },
  },
  'crimson-velvet': {
    id: 'crimson-velvet',
    name: 'Crimson Velvet',
    subtitle: 'Repertory theatre curtain & rose-tinted archival stock',
    swatchDark: '#FF7080',
    swatchLight: '#A11E35',
    dark: {
      surface: '#171113',
      surfaceDim: '#110C0E',
      surfaceLow: '#20171A',
      surfaceContainer: '#271C20',
      surfaceHigh: '#322429',
      surfaceHighest: '#3F2D33',
      onSurface: '#F5ECEF',
      onSurfaceVariant: '#C4A8B0',
      outline: '#8E737B',
      outlineVariant: '#423037',
      primary: '#FF7080',
      onPrimary: '#1A0D10',
      primaryText: '#FF94A0',
      primarySoft: 'rgba(255, 112, 128, 0.15)',
      success: '#6CD4B0',
      warning: '#F2B86A',
      error: '#FFB4AB',
      errorSoft: 'rgba(186, 26, 26, 0.28)',
    },
    light: {
      surface: '#F7F0EE',
      surfaceDim: '#EADFD9',
      surfaceLow: '#F2E9E6',
      surfaceContainer: '#EBDEDA',
      surfaceHigh: '#E2D2CD',
      surfaceHighest: '#D9C5BF',
      onSurface: '#1D1316',
      onSurfaceVariant: '#594248',
      outline: '#7A5E65',
      outlineVariant: '#CEB6BC',
      primary: '#A11E35',
      onPrimary: '#FFFFFF',
      primaryText: '#8F192E',
      primarySoft: 'rgba(161, 30, 53, 0.10)',
      success: '#1F5E4E',
      warning: '#8C4A00',
      error: '#9F1414',
      errorSoft: 'rgba(159, 20, 20, 0.10)',
    },
  },
  'cobalt-slate': {
    id: 'cobalt-slate',
    name: 'Cobalt Slate',
    subtitle: 'Blue-hour projection booth & cool cotton programme paper',
    swatchDark: '#73A8FF',
    swatchLight: '#1D4FA8',
    dark: {
      surface: '#11151C',
      surfaceDim: '#0C0F15',
      surfaceLow: '#171D26',
      surfaceContainer: '#1D2531',
      surfaceHigh: '#26303F',
      surfaceHighest: '#313D50',
      onSurface: '#ECF0F7',
      onSurfaceVariant: '#A7B4C9',
      outline: '#73829A',
      outlineVariant: '#303A4A',
      primary: '#73A8FF',
      onPrimary: '#0B1424',
      primaryText: '#94BDFF',
      primarySoft: 'rgba(115, 168, 255, 0.14)',
      success: '#6CD4B0',
      warning: '#F2B86A',
      error: '#FFB4AB',
      errorSoft: 'rgba(186, 26, 26, 0.28)',
    },
    light: {
      surface: '#F0F3F8',
      surfaceDim: '#E1E7F0',
      surfaceLow: '#E9EEF5',
      surfaceContainer: '#E1E7F1',
      surfaceHigh: '#D5DDEA',
      surfaceHighest: '#C8D3E3',
      onSurface: '#111824',
      onSurfaceVariant: '#424F66',
      outline: '#5E6E87',
      outlineVariant: '#BCC7D9',
      primary: '#1D4FA8',
      onPrimary: '#FFFFFF',
      primaryText: '#1A4594',
      primarySoft: 'rgba(29, 79, 168, 0.10)',
      success: '#1D5E4C',
      warning: '#884E00',
      error: '#A61717',
      errorSoft: 'rgba(166, 23, 23, 0.10)',
    },
  },
  'moss-olive': {
    id: 'moss-olive',
    name: 'Moss & Linen',
    subtitle: 'Botanical darkroom & warm flax paper with olive-sage accents',
    swatchDark: '#99CC68',
    swatchLight: '#3C6618',
    dark: {
      surface: '#131612',
      surfaceDim: '#0E110D',
      surfaceLow: '#1A1E18',
      surfaceContainer: '#21261E',
      surfaceHigh: '#2A3127',
      surfaceHighest: '#353E31',
      onSurface: '#EEF2E9',
      onSurfaceVariant: '#AEBAA5',
      outline: '#7B8872',
      outlineVariant: '#343D30',
      primary: '#99CC68',
      onPrimary: '#131A0D',
      primaryText: '#AFDA84',
      primarySoft: 'rgba(153, 204, 104, 0.14)',
      success: '#7AD99E',
      warning: '#F2B86A',
      error: '#FFB4AB',
      errorSoft: 'rgba(186, 26, 26, 0.28)',
    },
    light: {
      surface: '#F2F4EC',
      surfaceDim: '#E4E8DB',
      surfaceLow: '#ECEFE5',
      surfaceContainer: '#E4E8DC',
      surfaceHigh: '#D8DEC9',
      surfaceHighest: '#CCD4BA',
      onSurface: '#151A12',
      onSurfaceVariant: '#44503D',
      outline: '#627058',
      outlineVariant: '#C0CBB4',
      primary: '#3C6618',
      onPrimary: '#FFFFFF',
      primaryText: '#335714',
      primarySoft: 'rgba(60, 102, 24, 0.10)',
      success: '#1D5E4C',
      warning: '#884E00',
      error: '#A61717',
      errorSoft: 'rgba(166, 23, 23, 0.10)',
    },
  },
};

export const PALETTE_LIST: PaletteDefinition[] = Object.values(PALETTES);

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
}

export function resolvePolarity(mode: ThemeMode, systemPrefersDark: boolean): 'dark' | 'light' {
  if (mode === 'system') return systemPrefersDark ? 'dark' : 'light';
  return mode;
}

export function resolveThemeTokens(polarity: 'dark' | 'light', paletteId: PaletteId): ThemeTokens {
  return PALETTES[paletteId][polarity];
}
