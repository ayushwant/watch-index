import React, { useEffect, useRef, useState } from 'react';
import { CATALOG_PALETTES, type CountryCode } from '@watchindex/shared';
import { useApp } from '../theme';

interface ThemePopoverProps {
  open: boolean;
  onClose: () => void;
}

const COUNTRIES: Array<{ code: CountryCode; label: string }> = [
  { code: 'IN', label: 'IN' },
  { code: 'US', label: 'US' },
  { code: 'UK', label: 'UK' },
];

export const ThemePopover: React.FC<ThemePopoverProps> = ({ open, onClose }) => {
  const {
    themePrefs,
    wallpaperImage,
    wallpaperError,
    country,
    archivalPlatesOnly,
    updateThemePrefs,
    setWallpaperFile,
    removeWallpaper,
    resetAppearance,
    setCountry,
    setArchivalPlatesOnly,
  } = useApp();

  const ref = useRef<HTMLDivElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setLocalError(null);
    setPreparing(true);
    try {
      await setWallpaperFile(file);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not open image.');
    } finally {
      setPreparing(false);
    }
  };

  const errMsg = localError || wallpaperError;

  return (
    <section
      ref={ref}
      role="dialog"
      aria-label="Theme"
      className="theme-menu panel-elevated animate-enter absolute right-0 top-full z-50 mt-2 space-y-4 p-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--outline-variant)] pb-2.5">
        <h2 className="font-display text-lg text-[var(--on-surface)]">Theme</h2>
        <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={onClose}>
          Close
        </button>
      </div>

      {/* Approved Light Palettes */}
      <fieldset>
        <legend className="mb-2 text-xs font-semibold text-[var(--on-surface)]">Light palettes</legend>
        <div className="grid grid-cols-2 gap-2">
          {CATALOG_PALETTES.map((preset) => {
            const active =
              !themePrefs.adaptive &&
              themePrefs.accent.toLowerCase() === preset.accent.toLowerCase() &&
              themePrefs.page.toLowerCase() === preset.page.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  updateThemePrefs({ accent: preset.accent, page: preset.page, adaptive: false })
                }
                className="theme-preset btn-ghost flex items-center gap-2 px-2.5 py-2 text-left text-xs"
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-black/10"
                  style={{ backgroundColor: preset.accent }}
                />
                <span className="truncate">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Custom Accent & Page Colors */}
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-xs font-semibold text-[var(--on-surface)]">Custom colors</legend>
        <label className="theme-color text-xs text-[var(--on-surface)]">
          <span>Accent</span>
          <input
            type="color"
            aria-label="Custom accent color"
            value={themePrefs.accent}
            onChange={(e) => updateThemePrefs({ accent: e.target.value, adaptive: false })}
          />
        </label>
        <label className="theme-color text-xs text-[var(--on-surface)]">
          <span>Page</span>
          <input
            type="color"
            aria-label="Custom page color"
            value={themePrefs.page}
            onChange={(e) => updateThemePrefs({ page: e.target.value, adaptive: false })}
          />
        </label>
      </fieldset>

      {/* Background Image Upload, Palette Matching, & 0–100% Visibility Slider */}
      <fieldset className="space-y-2.5 border-t border-[var(--outline-variant)] pt-3">
        <legend className="text-xs font-semibold text-[var(--on-surface)]">Background image</legend>
        <div className="flex flex-wrap items-center gap-2">
          <label className="theme-upload btn-ghost inline-flex cursor-pointer items-center justify-center px-3 py-1.5 text-xs">
            <span>{preparing ? 'Preparing image…' : wallpaperImage ? 'Replace image' : 'Upload image'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              aria-label="Upload background image"
              className="sr-only"
              disabled={preparing}
              onChange={(e) => void handleFileChange(e)}
            />
          </label>
          {wallpaperImage && (
            <button
              type="button"
              className="text-xs font-medium text-[var(--error)] hover:underline"
              onClick={removeWallpaper}
            >
              Remove image
            </button>
          )}
        </div>

        {wallpaperImage && (
          <div className="space-y-2.5 rounded-[8px] border border-[var(--outline-variant)] bg-[var(--surface-container)] p-2.5">
            <label className="flex cursor-pointer items-start gap-2 text-xs text-[var(--on-surface)]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={themePrefs.adaptive}
                onChange={(e) => updateThemePrefs({ adaptive: e.target.checked })}
              />
              <span>Match interface colors to the image</span>
            </label>

            <label className="grid gap-1 text-xs text-[var(--on-surface)]">
              <span className="flex items-center justify-between">
                <span>Image visibility</span>
                <span className="font-mono-num text-[11px] font-semibold text-[var(--primary-text)]">
                  {themePrefs.strength}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="Image visibility"
                value={themePrefs.strength}
                onChange={(e) => updateThemePrefs({ strength: Number(e.target.value) })}
              />
            </label>
          </div>
        )}

        <p className="text-[11px] text-[var(--on-surface-variant)]">
          Default wallpaper is built in; uploaded images stay private in this browser.
        </p>
      </fieldset>

      {/* Availability & Certs Region */}
      <div className="border-t border-[var(--outline-variant)] pt-3">
        <label className="mb-1.5 block text-xs font-semibold text-[var(--on-surface)]">
          Availability & certs region
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {COUNTRIES.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => setCountry(c.code)}
              className={`rounded-[7px] border px-2 py-1.5 text-xs font-medium transition-colors ${
                country === c.code
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Poster Images toggle */}
      <label className="flex cursor-pointer items-center justify-between border-t border-[var(--outline-variant)] pt-3 text-xs">
        <span>
          <span className="block font-semibold text-[var(--on-surface)]">Load poster images</span>
          <span className="block text-[11px] text-[var(--on-surface-variant)]">
            TMDB & AniList CDNs (off = clean text plates)
          </span>
        </span>
        <input
          type="checkbox"
          checked={!archivalPlatesOnly}
          onChange={(e) => setArchivalPlatesOnly(!e.target.checked)}
          className="h-4 w-4"
        />
      </label>

      {errMsg && (
        <p role="status" className="text-xs text-[var(--error)]">
          {errMsg}
        </p>
      )}

      <button
        type="button"
        className="btn-ghost w-full py-2 text-xs font-medium"
        onClick={resetAppearance}
      >
        Reset appearance
      </button>
    </section>
  );
};
