import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert } from 'lucide-react';
import type { FacetBucket, FilterAST, MediaKind, PeopleRole } from '@watchindex/shared';

interface FilterWorkbenchProps {
  filter: FilterAST;
  facets: Record<string, FacetBucket[]>;
  onChange: (next: Partial<FilterAST>) => void;
}

const PRIMARY_KINDS: Array<{ id: MediaKind; label: string }> = [
  { id: 'movie', label: 'Movie' },
  { id: 'series', label: 'Series' },
  { id: 'miniseries', label: 'Miniseries' },
  { id: 'short', label: 'Short' },
  { id: 'ova', label: 'OVA' },
  { id: 'ona', label: 'ONA' },
];

const CATEGORIES = [
  { id: 'anime', label: 'Anime' },
  { id: 'live_action', label: 'Live Action' },
  { id: 'arthouse', label: 'Arthouse' },
  { id: 'kdrama', label: 'K-Drama' },
  { id: 'bollywood_indian', label: 'Indian' },
  { id: 'western_animation', label: 'Animation' },
  { id: 'documentary', label: 'Documentary' },
  { id: 'black_and_white', label: 'B&W' },
];

const GENRES = [
  'Drama', 'Comedy', 'Romance', 'Thriller', 'Mystery', 'Crime', 'Sci-Fi', 'Fantasy',
  'Action', 'Adventure', 'Horror', 'Animation', 'History', 'War', 'Family', 'Music',
];

const SUBGENRES = [
  'Rom-Com', 'Slow Burn', 'Neo-Noir', 'Psychological', 'Slice of Life', 'Indie',
  'Time Loop', 'Dystopian', 'Whodunit', 'Cozy', 'Satire', 'Visual Feast', 'Period Piece', 'Surreal',
];

const PROVIDERS_BY_COUNTRY: Record<string, string[]> = {
  IN: ['Netflix', 'Prime Video', 'JioHotstar', 'MUBI', 'Crunchyroll', 'SonyLIV', 'Apple TV+', 'Apple TV'],
  US: ['Netflix', 'Max', 'Criterion', 'Hulu', 'Apple TV+', 'Crunchyroll', 'Prime Video', 'Disney+'],
  UK: ['MUBI', 'BFI Player', 'Netflix', 'Disney+', 'Prime Video', 'Crunchyroll', 'Apple TV+'],
};

const CERTS_BY_COUNTRY: Record<string, string[]> = {
  IN: ['U', 'U/A', 'A'],
  US: ['G', 'PG', 'PG-13', 'R', 'TV-14', 'TV-MA'],
  UK: ['U', 'PG', '12A', '15', '18'],
};

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'cn', label: 'Cantonese' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'ta', label: 'Tamil' },
];

const AWARDS = ['Oscar', 'Cannes', 'BAFTA', 'Venice', 'National Film'];

function cycleTriState(
  val: string,
  include: string[],
  exclude: string[],
): { include: string[]; exclude: string[] } {
  if (include.includes(val)) {
    return { include: include.filter((v) => v !== val), exclude: [...exclude, val] };
  }
  if (exclude.includes(val)) {
    return { include, exclude: exclude.filter((v) => v !== val) };
  }
  return { include: [...include, val], exclude };
}

const Accordion: React.FC<{ title: string; defaultOpen?: boolean; badge?: string; children: React.ReactNode }> = ({
  title,
  defaultOpen = false,
  badge,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-[var(--outline-variant)] py-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-2 font-mono-num text-[10px] uppercase tracking-[0.13em] text-[var(--on-surface)]">
          {open ? <ChevronDown className="h-3.5 w-3.5 text-[var(--primary-text)]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--on-surface-variant)]" />}
          {title}
        </span>
        {badge && <span className="font-mono-num text-[9px] text-[var(--primary-text)]">{badge}</span>}
      </button>
      {open && <div className="mt-2.5">{children}</div>}
    </section>
  );
};

export const FilterWorkbench: React.FC<FilterWorkbenchProps> = ({ filter, facets, onChange }) => {
  const [personInput, setPersonInput] = useState('');
  const [studioInput, setStudioInput] = useState('');
  const [tagInput, setTagInput] = useState('');

  const facetCount = (key: string, val: string): number | undefined => {
    const match = (facets[key] ?? []).find((b) => b.value.toLowerCase() === val.toLowerCase());
    return match?.count;
  };

  const providers = PROVIDERS_BY_COUNTRY[filter.country] ?? PROVIDERS_BY_COUNTRY.IN;
  const certs = CERTS_BY_COUNTRY[filter.country] ?? CERTS_BY_COUNTRY.IN;

  return (
    <div className="text-xs">
      <p className="mb-2 border-b border-[var(--outline-variant)] pb-2 font-mono-num text-[9px] text-[var(--on-surface-variant)]">
        Tip: Click chips to cycle <span className="text-[var(--primary-text)]">INCLUDE</span> →{' '}
        <span className="text-[var(--error)]">EXCLUDE</span> → OFF
      </p>

      {/* Media Type & Axis */}
      <Accordion title="Format & Axis" defaultOpen badge={filter.kinds.length + filter.categories.length ? `${filter.kinds.length + filter.categories.length}` : undefined}>
        <div className="mb-2 flex flex-wrap gap-1">
          {PRIMARY_KINDS.map((k) => {
            const inc = filter.kinds.includes(k.id);
            const exc = filter.excludeKinds.includes(k.id);
            const cnt = facetCount('kind', k.id);
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => {
                  const res = cycleTriState(k.id, filter.kinds, filter.excludeKinds);
                  onChange({ kinds: res.include as MediaKind[], excludeKinds: res.exclude as MediaKind[], page: 1 });
                }}
                className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
              >
                <span>{k.label}</span>
                {cnt !== undefined && <span className="font-mono-num text-[9px] opacity-70">{cnt}</span>}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => {
            const inc = filter.categories.includes(c.id);
            const exc = filter.excludeCategories.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  const res = cycleTriState(c.id, filter.categories, filter.excludeCategories);
                  onChange({ categories: res.include, excludeCategories: res.exclude, page: 1 });
                }}
                className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </Accordion>

      {/* Genres & Subgenres */}
      <Accordion title="Genres & Subgenres" defaultOpen badge={filter.genres.length + filter.subgenres.length ? `${filter.genres.length + filter.subgenres.length}` : undefined}>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono-num text-[9px] uppercase text-[var(--on-surface-variant)]">Genre Match</span>
          <div className="flex gap-1">
            {(['any', 'all'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ genreMode: mode, page: 1 })}
                className={`rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[9px] uppercase ${
                  filter.genreMode === mode ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]' : 'border-[var(--outline-variant)] text-[var(--on-surface-variant)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-1">
          {GENRES.map((g) => {
            const inc = filter.genres.includes(g);
            const exc = filter.excludeGenres.includes(g);
            return (
              <button
                key={g}
                type="button"
                onClick={() => {
                  const res = cycleTriState(g, filter.genres, filter.excludeGenres);
                  onChange({ genres: res.include, excludeGenres: res.exclude, page: 1 });
                }}
                className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
              >
                {g}
              </button>
            );
          })}
        </div>
        <div className="mb-1.5 font-mono-num text-[9px] uppercase text-[var(--on-surface-variant)]">Subgenres & Vibes</div>
        <div className="flex flex-wrap gap-1">
          {SUBGENRES.map((s) => {
            const inc = filter.subgenres.includes(s);
            const exc = filter.excludeSubgenres.includes(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  const res = cycleTriState(s, filter.subgenres, filter.excludeSubgenres);
                  onChange({ subgenres: res.include, excludeSubgenres: res.exclude, page: 1 });
                }}
                className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
              >
                {s}
              </button>
            );
          })}
        </div>
      </Accordion>

      {/* Ratings & Hidden Gems */}
      <Accordion title="Scores & Quality" defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">IMDb Min</span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.1}
              placeholder="e.g. 7.5"
              value={filter.minImdb ?? ''}
              onChange={(e) => onChange({ minImdb: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
          <label className="block">
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">IMDb Max</span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.1}
              placeholder="10.0"
              value={filter.maxImdb ?? ''}
              onChange={(e) => onChange({ maxImdb: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
          <label className="block">
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">Votes Min</span>
            <input
              type="number"
              step={1000}
              placeholder="e.g. 5000"
              value={filter.minVotes ?? ''}
              onChange={(e) => onChange({ minVotes: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
          <label className="block">
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">RT % Min</span>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="e.g. 80"
              value={filter.minRt ?? ''}
              onChange={(e) => onChange({ minRt: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
        </div>
        <div className="mt-2 space-y-1.5">
          <label className="flex cursor-pointer items-center justify-between text-[11px]">
            <span>Hidden Gems (IMDb ≥ 7.6, ≤ 120k votes)</span>
            <input
              type="checkbox"
              checked={filter.hiddenGemsOnly}
              onChange={(e) => onChange({ hiddenGemsOnly: e.target.checked, page: 1 })}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-[11px]">
            <span>Has Critics Score (RT / Metacritic)</span>
            <input
              type="checkbox"
              checked={filter.hasCriticsScore}
              onChange={(e) => onChange({ hasCriticsScore: e.target.checked, page: 1 })}
            />
          </label>
        </div>
      </Accordion>

      {/* Era & Runtime */}
      <Accordion title="Era & Runtime">
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">Year From</span>
            <input
              type="number"
              min={1890}
              max={2035}
              placeholder="1950"
              value={filter.minYear ?? ''}
              onChange={(e) => onChange({ minYear: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
          <label>
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">Year To</span>
            <input
              type="number"
              min={1890}
              max={2035}
              placeholder="2026"
              value={filter.maxYear ?? ''}
              onChange={(e) => onChange({ maxYear: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
          <label>
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">Min (min)</span>
            <input
              type="number"
              placeholder="0"
              value={filter.minRuntime ?? ''}
              onChange={(e) => onChange({ minRuntime: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
          <label>
            <span className="font-mono-num text-[9px] text-[var(--on-surface-variant)]">Max (min)</span>
            <input
              type="number"
              placeholder="100"
              value={filter.maxRuntime ?? ''}
              onChange={(e) => onChange({ maxRuntime: e.target.value === '' ? null : Number(e.target.value), page: 1 })}
              className="wi-input mt-0.5 w-full px-2 py-1 font-mono-num text-xs"
            />
          </label>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {[90, 100, 120].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChange({ maxRuntime: filter.maxRuntime === m ? null : m, page: 1 })}
              className={`chip font-mono-num ${filter.maxRuntime === m ? 'chip-active' : ''}`}
            >
              ≤ {m}m
            </button>
          ))}
          {[1990, 2000, 2010, 2020].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() =>
                onChange({
                  minYear: filter.minYear === d ? null : d,
                  maxYear: filter.minYear === d ? null : d + 9,
                  page: 1,
                })
              }
              className={`chip font-mono-num ${filter.minYear === d && filter.maxYear === d + 9 ? 'chip-active' : ''}`}
            >
              {d}s
            </button>
          ))}
        </div>
        <label className="mt-2.5 block">
          <div className="flex justify-between font-mono-num text-[9px] text-[var(--on-surface-variant)]">
            <span>Max Binge Hours (Series/Anime)</span>
            <span>{filter.maxBingeHours ? `≤ ${filter.maxBingeHours}h` : 'Any'}</span>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            step={1}
            value={filter.maxBingeHours ?? 0}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange({ maxBingeHours: v === 0 ? null : v, page: 1 });
            }}
            className="mt-1 w-full"
          />
        </label>
      </Accordion>

      {/* Availability & Region (Default IN) */}
      <Accordion title={`Availability · ${filter.country}`} defaultOpen>
        <div className="mb-2 flex gap-1">
          {(['any', 'flatrate', 'free', 'rent'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ providerMode: mode, page: 1 })}
              className={`rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[9px] uppercase ${
                filter.providerMode === mode ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-text)]' : 'border-[var(--outline-variant)] text-[var(--on-surface-variant)]'
              }`}
            >
              {mode === 'flatrate' ? 'Stream' : mode}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {providers.map((p) => {
            const active = filter.providers.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() =>
                  onChange({
                    providers: active ? filter.providers.filter((x) => x !== p) : [...filter.providers, p],
                    page: 1,
                  })
                }
                className={`chip ${active ? 'chip-active' : ''}`}
              >
                {p}
              </button>
            );
          })}
        </div>
        <div className="mt-2.5 flex items-center gap-1">
          <span className="mr-1 font-mono-num text-[9px] text-[var(--on-surface-variant)]">Cert:</span>
          {certs.map((c) => {
            const active = filter.certifications.includes(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() =>
                  onChange({
                    certifications: active ? filter.certifications.filter((x) => x !== c) : [...filter.certifications, c],
                    page: 1,
                  })
                }
                className={`chip font-mono-num ${active ? 'chip-active' : ''}`}
              >
                {c}
              </button>
            );
          })}
        </div>
      </Accordion>

      {/* Languages */}
      <Accordion title="Language & Origin">
        <div className="flex flex-wrap gap-1">
          {LANGUAGES.map((l) => {
            const inc = filter.languages.includes(l.code);
            const exc = filter.excludeLanguages.includes(l.code);
            return (
              <button
                key={l.code}
                type="button"
                onClick={() => {
                  const res = cycleTriState(l.code, filter.languages, filter.excludeLanguages);
                  onChange({ languages: res.include, excludeLanguages: res.exclude, page: 1 });
                }}
                className={`chip ${inc ? 'chip-active' : exc ? 'chip-exclude' : ''}`}
              >
                {l.label}
              </button>
            );
          })}
        </div>
      </Accordion>

      {/* Vibe & Pacing Spectrum */}
      <Accordion title="Pacing & Tone Spectrum">
        <label className="block">
          <div className="flex justify-between font-mono-num text-[9px] text-[var(--on-surface-variant)]">
            <span>Slow Burn</span>
            <span>Kinetic ≤ {filter.maxPacing ?? 100}</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={filter.maxPacing ?? 100}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange({ maxPacing: v === 100 ? null : v, page: 1 });
            }}
            className="mt-1 w-full"
          />
        </label>
        <label className="mt-2 block">
          <div className="flex justify-between font-mono-num text-[9px] text-[var(--on-surface-variant)]">
            <span>Light / Warm</span>
            <span>Dark / Bleak ≤ {filter.maxTone ?? 100}</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={filter.maxTone ?? 100}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange({ maxTone: v === 100 ? null : v, page: 1 });
            }}
            className="mt-1 w-full"
          />
        </label>
      </Accordion>

      {/* People & Crew AND Matching */}
      <Accordion title="People & Collaborators">
        <select
          value={filter.peopleRole}
          onChange={(e) => onChange({ peopleRole: e.target.value as PeopleRole, page: 1 })}
          className="wi-input mb-1.5 w-full px-2 py-1 text-xs"
        >
          <option value="any">Any Role</option>
          <option value="director">Director</option>
          <option value="writer">Screenwriter</option>
          <option value="creator">Creator / Showrunner</option>
          <option value="composer">Composer</option>
          <option value="cinematographer">Cinematographer</option>
          <option value="actor">Actor</option>
          <option value="voice_actor">Voice Actor</option>
        </select>
        <form
          className="flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const val = personInput.trim();
            if (!val) return;
            onChange({ people: [...new Set([...filter.people, val])], page: 1 });
            setPersonInput('');
          }}
        >
          <input
            value={personInput}
            onChange={(e) => setPersonInput(e.target.value)}
            placeholder="e.g. Wong Kar-wai"
            className="wi-input flex-1 px-2 py-1 text-xs"
          />
          <button type="submit" className="btn-ghost px-2 py-1 font-mono-num text-[10px]">Add</button>
        </form>
        {filter.people.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {filter.people.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onChange({ people: filter.people.filter((x) => x !== p), page: 1 })}
                className="chip chip-active"
              >
                {p} ×
              </button>
            ))}
          </div>
        )}
      </Accordion>

      {/* Studios, Tags & AniList Discipline */}
      <Accordion title="Studios, Tags & Anime">
        <form
          className="mb-2 flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!studioInput.trim()) return;
            onChange({ studios: [...new Set([...filter.studios, studioInput.trim()])], page: 1 });
            setStudioInput('');
          }}
        >
          <input
            value={studioInput}
            onChange={(e) => setStudioInput(e.target.value)}
            placeholder="Studio (e.g. A24, Madhouse)"
            className="wi-input flex-1 px-2 py-1 text-xs"
          />
          <button type="submit" className="btn-ghost px-2 py-1 font-mono-num text-[10px]">Add</button>
        </form>
        <form
          className="mb-2 flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!tagInput.trim()) return;
            onChange({ tags: [...new Set([...filter.tags, tagInput.trim()])], page: 1 });
            setTagInput('');
          }}
        >
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            placeholder="Tag / motif (e.g. Dreams)"
            className="wi-input flex-1 px-2 py-1 text-xs"
          />
          <button type="submit" className="btn-ghost px-2 py-1 font-mono-num text-[10px]">Add</button>
        </form>
        <label className="mb-2 block">
          <div className="flex justify-between font-mono-num text-[9px] text-[var(--on-surface-variant)]">
            <span>AniList Min Tag Rank</span>
            <span>{filter.anilistMinRank}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={95}
            step={5}
            value={filter.anilistMinRank}
            onChange={(e) => onChange({ anilistMinRank: Number(e.target.value), page: 1 })}
            className="mt-1 w-full"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between text-[11px]">
          <span>Blur Spoiler Tags</span>
          <input
            type="checkbox"
            checked={filter.hideSpoilers}
            onChange={(e) => onChange({ hideSpoilers: e.target.checked, page: 1 })}
          />
        </label>
      </Accordion>

      {/* Awards & Format Flags */}
      <Accordion title="Awards & Print Flags">
        <div className="mb-2 flex flex-wrap gap-1">
          {AWARDS.map((a) => {
            const active = filter.awards.includes(a);
            return (
              <button
                key={a}
                type="button"
                onClick={() =>
                  onChange({
                    awards: active ? filter.awards.filter((x) => x !== a) : [...filter.awards, a],
                    page: 1,
                  })
                }
                className={`chip ${active ? 'chip-active' : ''}`}
              >
                {a}
              </button>
            );
          })}
        </div>
        <div className="space-y-1.5 text-[11px]">
          <label className="flex cursor-pointer items-center justify-between">
            <span>Winners Only</span>
            <input type="checkbox" checked={filter.winnerOnly} onChange={(e) => onChange({ winnerOnly: e.target.checked, page: 1 })} />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span>Black & White Print</span>
            <input type="checkbox" checked={filter.bwOnly} onChange={(e) => onChange({ bwOnly: e.target.checked, page: 1 })} />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span>Standalone Only (no franchise)</span>
            <input type="checkbox" checked={filter.standaloneOnly} onChange={(e) => onChange({ standaloneOnly: e.target.checked, page: 1 })} />
          </label>
        </div>
      </Accordion>

      {/* Household Status */}
      <Accordion title="Household Status">
        <div className="mb-2 flex flex-wrap gap-1">
          {(['all', 'unwatched', 'plan', 'watching', 'watched', 'favorite'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onChange({ watchStatus: st, page: 1 })}
              className={`chip capitalize ${filter.watchStatus === st ? 'chip-active' : ''}`}
            >
              {st}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center justify-between text-[11px]">
          <span>Unwatched by everyone</span>
          <input
            type="checkbox"
            checked={filter.unwatchedByAll}
            onChange={(e) => onChange({ unwatchedByAll: e.target.checked, page: 1 })}
          />
        </label>
      </Accordion>

      {/* Adult index toggle (off by default) */}
      <div className="mt-3 rounded-[3px] border border-[var(--outline-variant)] bg-[var(--surface-dim)] p-2.5">
        <label className="flex cursor-pointer items-start justify-between gap-2 text-[11px]">
          <span className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
            <span>
              <span className="block font-medium text-[var(--on-surface)]">Include IMDb isAdult = 1</span>
              <span className="block text-[10px] text-[var(--on-surface-variant)]">
                Off by default. Mainstream A/R titles always show.
              </span>
            </span>
          </span>
          <input
            type="checkbox"
            checked={filter.includeAdult}
            onChange={(e) => onChange({ includeAdult: e.target.checked, page: 1 })}
            className="mt-0.5"
          />
        </label>
      </div>
    </div>
  );
};
