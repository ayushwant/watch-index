import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { CountryCode, LogicMode } from '@watchindex/shared';
import { hasAnyOrLogic, useApp, type FilterLogicDefaults } from '../theme';

const SECTION_BOUNDARIES: Array<{ id: string; label: string; hint: string }> = [
  { id: 'genres', label: 'Format & Axis ↔ Genres', hint: 'e.g. Movie AND/OR Romance' },
  { id: 'subgenres', label: 'Genres ↔ Subgenres & Vibes', hint: 'e.g. Romance AND/OR Rom-Com' },
  { id: 'scores', label: 'Subgenres ↔ Scores & Quality', hint: 'Combine vibes with IMDb/TMDB/RT/MC/AniList/MAL' },
  { id: 'availability', label: 'Scores ↔ Availability', hint: 'Combine ratings with streaming providers & certs' },
  { id: 'era', label: 'Availability ↔ Era & Runtime', hint: 'Combine providers with year & duration' },
  { id: 'language', label: 'Era ↔ Language & Origin', hint: 'Combine runtime with language & country' },
  { id: 'pacing', label: 'Language ↔ Pacing & Tone', hint: 'Combine language with pacing/tone sliders' },
  { id: 'people', label: 'Pacing ↔ People & Collaborators', hint: 'Combine vibe with directors/cast' },
  { id: 'tags', label: 'People ↔ Studios, Tags & Anime', hint: 'Combine people with studios/networks/keywords' },
  { id: 'awards', label: 'Studios & Tags ↔ Awards', hint: 'Combine tags with festival honours & flags' },
  { id: 'watch', label: 'Awards ↔ My Watch Status', hint: 'Combine awards with watched/unwatched/favorite' },
];

const WITHIN_FILTERS: Array<{
  key: keyof Omit<FilterLogicDefaults, 'crossFilterMode' | 'sectionJoins'>;
  label: string;
  hint: string;
}> = [
  { key: 'categoryMode', label: 'Categories', hint: 'Anime, Live Action, Arthouse, Indian…' },
  { key: 'genreMode', label: 'Genres', hint: 'Action, Animation, Comedy, Romance…' },
  { key: 'subgenreMode', label: 'Subgenres & Vibes', hint: 'Rom-Com, Slow Burn, Neo-Noir…' },
  { key: 'providerMatchMode', label: 'Streaming providers', hint: 'Netflix, Prime Video, JioHotstar…' },
  { key: 'countryMode', label: 'Origin countries', hint: 'IN, US, JP, KR, GB, FR…' },
  { key: 'peopleMode', label: 'People & Collaborators', hint: 'Multiple directors, writers, or cast' },
  { key: 'studioMode', label: 'Studios', hint: 'A24, Madhouse, Fortiche…' },
  { key: 'networkMode', label: 'Networks', hint: 'HBO, Netflix, tvN…' },
  { key: 'tagMode', label: 'Weighted tags / keywords', hint: 'romcom, Dreams, Space…' },
  { key: 'awardMode', label: 'Awards', hint: 'Oscar, Cannes, BAFTA, Venice…' },
];

const COUNTRIES: CountryCode[] = ['IN', 'US', 'UK'];

const ModeSelect: React.FC<{
  ariaLabel: string;
  value: LogicMode;
  disabled?: boolean;
  onChange: (next: LogicMode) => void;
}> = ({ ariaLabel, value, disabled = false, onChange }) => (
  <select
    aria-label={ariaLabel}
    data-mode={value}
    value={value}
    disabled={disabled}
    onChange={(e) => onChange(e.target.value as LogicMode)}
    className="filter-logic-select min-w-[78px] px-2.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-55"
  >
    <option value="all">AND</option>
    <option value="any">OR</option>
  </select>
);

export const SettingsPage: React.FC = () => {
  const {
    country,
    setCountry,
    archivalPlatesOnly,
    setArchivalPlatesOnly,
    filterLogicDefaults,
    updateFilterLogicDefaults,
    resetFilterLogicDefaults,
  } = useApp();

  const globalOr = filterLogicDefaults.crossFilterMode === 'any';
  const customOrActive = hasAnyOrLogic(filterLogicDefaults);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="surface-backing flex flex-wrap items-end justify-between gap-4 border-b border-[var(--outline-variant)] pb-4">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-text)]">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Preferences & Filter Logic
          </div>
          <h1 className="font-display mt-1 text-3xl">Settings</h1>
          <p className="mt-1 text-sm text-[var(--on-surface-variant)]">
            Control default <strong className="text-[var(--on-surface)]">AND</strong> /{' '}
            <strong className="text-[var(--on-surface)]">OR</strong> rules privately for this browser so the Filter Workbench stays clean.
          </p>
        </div>

        <Link to="/explore" className="btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Explorer
        </Link>
      </div>

      {/* Default Filter Logic */}
      <section className="panel space-y-6 p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--outline-variant)] pb-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl">Filter Logic (AND / OR)</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--on-surface-variant)]">
              Default is <strong className="text-[var(--on-surface)]">AND</strong> everywhere. Whenever you switch any rule to{' '}
              <strong className="text-[var(--on-surface)]">OR</strong>, WatchIndex uses Venn ranking: titles matching{' '}
              <em>all</em> selected items (<strong className="text-[var(--on-surface)]">AND</strong> overlap) still appear first,
              followed by partial (<strong className="text-[var(--on-surface)]">OR</strong>) matches.
            </p>
          </div>

          <button
            type="button"
            onClick={resetFilterLogicDefaults}
            disabled={!customOrActive}
            className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset all to AND
          </button>
        </div>

        {/* Global across-sections rule */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--outline-variant)] bg-[var(--surface-container)] p-4">
          <div>
            <div className="text-sm font-semibold text-[var(--on-surface)]">Across all filter sections</div>
            <div className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
              {globalOr
                ? 'OR active globally — any active section matches, with full AND overlap listed first.'
                : 'AND (default) — titles must satisfy every active section, unless overridden below.'}
            </div>
          </div>
          <ModeSelect
            ariaLabel="Across all filter sections logic"
            value={filterLogicDefaults.crossFilterMode}
            onChange={(mode) => updateFilterLogicDefaults({ crossFilterMode: mode })}
          />
        </div>

        {/* Within each multi-value filter */}
        <div>
          <h3 className="mb-2.5 text-sm font-bold text-[var(--on-surface)]">Within each multi-value filter</h3>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {WITHIN_FILTERS.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-[9px] border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--on-surface)]">{item.label}</div>
                  <div className="truncate text-xs text-[var(--on-surface-variant)]">{item.hint}</div>
                </div>
                <ModeSelect
                  ariaLabel={`Within ${item.label} logic`}
                  value={filterLogicDefaults[item.key]}
                  onChange={(mode) => updateFilterLogicDefaults({ [item.key]: mode } as Partial<FilterLogicDefaults>)}
                />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--on-surface-variant)]">
            Note: Single-value fields (<em>Format</em>, <em>Original language</em>, <em>Certification</em>, and <em>My Watch Status</em>) can only hold one value per title, so selecting multiple options in those groups always matches any (OR).
          </p>
        </div>

        {/* Between adjacent sections */}
        <div>
          <h3 className="mb-2.5 text-sm font-bold text-[var(--on-surface)]">Between filter sections</h3>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {SECTION_BOUNDARIES.map((b) => {
              const mode: LogicMode = globalOr ? 'any' : (filterLogicDefaults.sectionJoins[b.id] ?? 'all');
              return (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3 rounded-[9px] border border-[var(--outline-variant)] bg-[var(--surface-low)] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--on-surface)]">{b.label}</div>
                    <div className="truncate text-xs text-[var(--on-surface-variant)]">{b.hint}</div>
                  </div>
                  <ModeSelect
                    ariaLabel={`${b.label} logic`}
                    value={mode}
                    disabled={globalOr}
                    onChange={(nextMode) =>
                      updateFilterLogicDefaults({
                        sectionJoins: { ...filterLogicDefaults.sectionJoins, [b.id]: nextMode },
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Catalog Preferences */}
      <section className="panel space-y-4 p-5 md:p-6">
        <h2 className="font-display text-xl">Catalog Preferences</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--outline-variant)] pb-4">
          <div>
            <div className="text-sm font-semibold text-[var(--on-surface)]">Default streaming & certification region</div>
            <div className="text-xs text-[var(--on-surface-variant)]">Used for streaming availability badges and age ratings.</div>
          </div>
          <div className="flex gap-1.5">
            {COUNTRIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountry(c)}
                className={`rounded-[8px] border px-3.5 py-1.5 text-xs font-semibold ${
                  country === c
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]'
                    : 'border-[var(--outline-variant)] bg-[var(--surface-low)] text-[var(--on-surface-variant)]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--on-surface)]">Load poster images</div>
            <div className="text-xs text-[var(--on-surface-variant)]">
              Fetch posters from TMDB & AniList CDNs (turn off for lightweight text plates).
            </div>
          </div>
          <input
            type="checkbox"
            checked={!archivalPlatesOnly}
            onChange={(e) => setArchivalPlatesOnly(!e.target.checked)}
            className="h-4 w-4"
          />
        </label>
      </section>
    </div>
  );
};
