import React, { useEffect, useRef } from 'react';
import { Monitor, Moon, Palette, Sun, Check } from 'lucide-react';
import { PALETTE_LIST, contrastRatio, type CountryCode, type ThemeMode } from '@watchindex/shared';
import { useApp } from '../theme';

interface ThemePopoverProps {
  open: boolean;
  onClose: () => void;
}

const MODES: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
  { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
  { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
  { id: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
];

const COUNTRIES: Array<{ code: CountryCode; label: string }> = [
  { code: 'IN', label: 'India (IN)' },
  { code: 'US', label: 'USA (US)' },
  { code: 'UK', label: 'UK (UK)' },
];

export const ThemePopover: React.FC<ThemePopoverProps> = ({ open, onClose }) => {
  const {
    profile,
    household,
    themeMode,
    resolvedPolarity,
    colorPalette,
    country,
    archivalPlatesOnly,
    setThemeMode,
    setColorPalette,
    setCountry,
    setArchivalPlatesOnly,
    switchDevProfile,
  } = useApp();

  const ref = useRef<HTMLDivElement>(null);
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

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

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Screening room appearance and profile settings"
      className="panel-elevated animate-enter absolute right-0 top-full z-50 mt-2 w-[320px] max-w-[92vw] p-4"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[var(--outline-variant)] pb-2.5">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-[var(--primary-text)]" />
          <span className="font-mono-num text-[11px] uppercase tracking-[0.12em] text-[var(--on-surface)]">
            Appearance & Profile
          </span>
        </div>
        <span className="font-mono-num text-[10px] text-[var(--on-surface-variant)]">
          Saved · {profile?.displayName ?? 'Local'}
        </span>
      </div>

      {/* Polarity mode: independent of palette */}
      <div className="mb-4">
        <label className="mb-1.5 block font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">
          Polarity Mode
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {MODES.map((m) => {
            const active = themeMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setThemeMode(m.id)}
                aria-pressed={active}
                className={`flex items-center justify-center gap-1.5 rounded-[2px] border px-2 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-dim)] text-[var(--on-surface-variant)] hover:border-[var(--outline)] hover:text-[var(--on-surface)]'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
        {themeMode === 'system' && (
          <p className="mt-1 font-mono-num text-[10px] text-[var(--on-surface-variant)]">
            Following OS preference → currently {resolvedPolarity}
          </p>
        )}
      </div>

      {/* 5 Editorial Palettes (independent from Dark/Light/System) */}
      <div className="mb-4">
        <label className="mb-1.5 block font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">
          Color Palette (WCAG AA Checked)
        </label>
        <div className="space-y-1.5">
          {PALETTE_LIST.map((pal) => {
            const active = colorPalette === pal.id;
            const tok = pal[resolvedPolarity];
            const ratio = contrastRatio(tok.onSurface, tok.surface);
            const btnRatio = contrastRatio(tok.onPrimary, tok.primary);
            return (
              <button
                key={pal.id}
                type="button"
                onClick={() => setColorPalette(pal.id)}
                aria-pressed={active}
                className={`flex w-full items-center justify-between rounded-[2px] border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-dim)] hover:border-[var(--outline)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex shrink-0 items-center">
                    <span
                      className="h-4 w-4 rounded-[2px] border border-black/20"
                      style={{ backgroundColor: tok.surface }}
                    />
                    <span
                      className="-ml-1.5 h-4 w-4 rounded-[2px] border border-black/20"
                      style={{ backgroundColor: tok.primary }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[var(--on-surface)]">{pal.name}</div>
                    <div className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">
                      AA {ratio}:1 text · {btnRatio}:1 btn
                    </div>
                  </div>
                </div>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--primary-text)]" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Default Availability Country */}
      <div className="mb-3 border-t border-[var(--outline-variant)] pt-3">
        <label className="mb-1.5 block font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">
          Availability & Certs Region
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {COUNTRIES.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => setCountry(c.code)}
              className={`rounded-[2px] border px-2 py-1 font-mono-num text-[11px] ${
                country === c.code
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                  : 'border-[var(--outline-variant)] bg-[var(--surface-dim)] text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]'
              }`}
            >
              {c.code}
            </button>
          ))}
        </div>
      </div>

      {/* Poster Images / Archival Plates toggle */}
      <label className="mb-3 flex cursor-pointer items-center justify-between border-t border-[var(--outline-variant)] pt-3 text-xs">
        <span>
          <span className="block font-medium text-[var(--on-surface)]">Load Poster Images</span>
          <span className="block text-[10px] text-[var(--on-surface-variant)]">
            TMDB & AniList CDNs (off = instant Archival Plates)
          </span>
        </span>
        <input
          type="checkbox"
          checked={!archivalPlatesOnly}
          onChange={(e) => setArchivalPlatesOnly(!e.target.checked)}
          className="h-4 w-4"
        />
      </label>

      {/* Local-only household switcher to verify independent per-profile preferences */}
      {isLocalHost && household.length > 1 && (
        <div className="border-t border-[var(--outline-variant)] pt-3">
          <div className="mb-1.5 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--on-surface-variant)]">
            Household Profile (Local Dev Switch)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {household.map((member) => {
              const active = profile?.email === member.email;
              return (
                <button
                  key={member.userId}
                  type="button"
                  onClick={() => void switchDevProfile(member.email)}
                  className={`chip ${active ? 'chip-active' : ''}`}
                >
                  {member.displayName}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
