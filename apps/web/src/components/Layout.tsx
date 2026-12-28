import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bookmark,
  Compass,
  Film,
  Keyboard,
  Layers,
  Palette,
  Scale,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../theme';
import { ThemePopover } from './ThemePopover';
import { ApiStatusStrip } from './ApiStatusStrip';

const NAV_ITEMS = [
  { to: '/', label: 'Discover', icon: Compass, end: true },
  { to: '/explore', label: 'Explorer', icon: Search },
  { to: '/compare', label: 'Compare', icon: Scale },
  { to: '/lists', label: 'Lists', icon: Bookmark },
  { to: '/people', label: 'People', icon: Users },
  { to: '/franchises', label: 'Franchises', icon: Layers },
  { to: '/health', label: 'Health', icon: Activity },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { country, compareIds, toastMessage } = useApp();
  const [themeOpen, setThemeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (typing) return;
      if (e.key === '/') {
        e.preventDefault();
        navigate('/explore');
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
        setThemeOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <div className="app-shell flex min-h-screen flex-col bg-[var(--surface)] text-[var(--on-surface)]">
      {/* Persistent Catalog masthead */}
      <header className="sticky top-0 z-40 border-b border-[var(--outline-variant)] bg-[var(--surface-dim)]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <Link to="/" className="flex shrink-0 items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                <Film className="h-4 w-4" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-display text-lg tracking-tight text-[var(--on-surface)]">WatchIndex</span>
                <span className="text-[10px] font-medium text-[var(--on-surface-variant)]">
                  Personal catalog
                </span>
              </span>
            </Link>

            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'border border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)] font-semibold'
                        : 'border border-transparent text-[var(--on-surface-variant)] hover:bg-[var(--surface-container)] hover:text-[var(--on-surface)]'
                    }`
                  }
                >
                  <item.icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.to === '/compare' && compareIds.length > 0 && (
                    <span className="ml-0.5 rounded-full bg-[var(--primary)] px-1.5 text-[10px] font-semibold text-[var(--on-primary)]">
                      {compareIds.length}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="relative flex shrink-0 items-center gap-2">
            <span
              className="hidden sm:inline-flex items-center rounded-[7px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-2 py-1 text-[11px] font-semibold text-[var(--on-surface-variant)]"
              title="Default availability and certification region"
            >
              {country}
            </span>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              className="hidden sm:inline-flex btn-ghost items-center justify-center p-1.5 text-[var(--on-surface-variant)] hover:text-[var(--on-surface)]"
            >
              <Keyboard className="h-4 w-4" />
            </button>
            <NavLink
              to="/settings"
              aria-label="Settings"
              title="Settings & filter logic"
              className={({ isActive }) =>
                `inline-flex items-center justify-center rounded-[8px] border p-1.5 transition-colors ${
                  isActive
                    ? 'border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)] hover:bg-[var(--surface-high)] hover:text-[var(--on-surface)]'
                }`
              }
            >
              <Settings className="h-4 w-4" />
            </NavLink>
            <button
              type="button"
              onClick={() => setThemeOpen((o) => !o)}
              aria-expanded={themeOpen}
              aria-label="Theme"
              className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--primary-text)]" />
              <span>Theme</span>
            </button>
            <ThemePopover open={themeOpen} onClose={() => setThemeOpen(false)} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-6 lg:pb-8">
        {children}
      </main>

      <ApiStatusStrip />

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[var(--outline-variant)] bg-[var(--surface-dim)] lg:hidden"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
                isActive ? 'text-[var(--primary-text)] font-semibold' : 'text-[var(--on-surface-variant)]'
              }`
            }
          >
            <item.icon className="h-4 w-4" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom-center toast above mobile bar */}
      {toastMessage && (
        <div
          role="status"
          className="panel-elevated fixed bottom-20 left-1/2 z-50 -translate-x-1/2 border-[var(--primary-border)] px-4 py-2 text-xs font-medium text-[var(--on-surface)] lg:bottom-6"
        >
          {toastMessage}
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div
          className="wi-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div className="panel-elevated w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between border-b border-[var(--outline-variant)] pb-2.5">
              <h2 className="font-display text-lg">Keyboard Shortcuts</h2>
              <button type="button" onClick={() => setShortcutsOpen(false)} className="btn-ghost p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2 text-xs">
              <li className="flex items-center justify-between">
                <span>Jump to Explorer query bar</span>
                <kbd className="rounded-[6px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-2 py-0.5 font-semibold">/</kbd>
              </li>
              <li className="flex items-center justify-between">
                <span>Toggle this shortcuts guide</span>
                <kbd className="rounded-[6px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-2 py-0.5 font-semibold">?</kbd>
              </li>
              <li className="flex items-center justify-between">
                <span>Close menus and dialogs</span>
                <kbd className="rounded-[6px] border border-[var(--outline-variant)] bg-[var(--surface-container)] px-2 py-0.5 font-semibold">Esc</kbd>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
