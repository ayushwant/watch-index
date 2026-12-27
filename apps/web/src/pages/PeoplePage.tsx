import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Search, Users } from 'lucide-react';
import { api, type PersonDetail, type PersonSummary } from '../lib/api';
import { useApp } from '../theme';
import { TitleCard } from '../components/TitleCard';

export const PeoplePage: React.FC = () => {
  const { country } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = Number(searchParams.get('id') || 0);

  const [q, setQ] = useState('');
  const [role, setRole] = useState('any');
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [detail, setDetail] = useState<PersonDetail | null>(null);

  useEffect(() => {
    api.getPeople(q, role).then((res) => setPeople(res.people)).catch(() => {});
  }, [q, role]);

  useEffect(() => {
    if (selectedId > 0) {
      api.getPerson(selectedId, country).then(setDetail).catch(() => setDetail(null));
    } else {
      setDetail(null);
    }
  }, [selectedId, country]);

  if (selectedId > 0 && detail) {
    return (
      <div className="space-y-6 animate-enter">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase text-[var(--on-surface-variant)] hover:text-[var(--primary-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All People & Collaborators
        </button>

        <div className="border-b border-[var(--outline-variant)] pb-4">
          <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--primary-text)]">
            Person Dossier · {detail.filmography.length} indexed credits
          </div>
          <h1 className="font-display mt-1 text-5xl">{detail.person.name}</h1>
          <Link
            to={`/explore?q=${encodeURIComponent(`person:"${detail.person.name}"`)}`}
            className="mt-2 inline-block font-mono-num text-[11px] text-[var(--primary-text)] hover:underline"
          >
            Open in Explorer →
          </Link>
        </div>

        {/* Frequent Collaborators graph strip */}
        {detail.collaborators.length > 0 && (
          <section className="panel p-4">
            <h2 className="font-display mb-3 text-2xl">Frequent Collaborators</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {detail.collaborators.map((c) => (
                <button
                  key={c.personId}
                  type="button"
                  onClick={() => setSearchParams({ id: String(c.personId) })}
                  className="flex flex-col rounded-[2px] border border-[var(--outline-variant)] bg-[var(--surface-dim)] p-2.5 text-left transition-colors hover:border-[var(--primary)]"
                >
                  <span className="font-medium text-xs text-[var(--on-surface)]">{c.name}</span>
                  <span className="mt-0.5 font-mono-num text-[10px] text-[var(--on-surface-variant)]">
                    {c.sharedTitles} shared · {c.roles.join(', ')}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="font-display mb-3 text-2xl">Indexed Filmography</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {detail.filmography.map((t) => (
              <TitleCard key={t.uid} title={t} variant="poster" />
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="border-b border-[var(--outline-variant)] pb-4">
        <div className="flex items-center gap-2 font-mono-num text-[10px] uppercase tracking-[0.14em] text-[var(--primary-text)]">
          <Users className="h-3.5 w-3.5" /> Cast & Crew Index
        </div>
        <h1 className="font-display mt-1 text-4xl">People & Collaborators</h1>
        <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
          Filter directors, screenwriters, composers, cinematographers, and cast — click any profile to explore recurring creative pairs.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface-variant)]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search director, writer, composer, actor..."
            className="wi-input w-full py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select value={role} onChange={(e) => setRole(e.target.value)} className="wi-input px-3 py-2 text-xs">
          <option value="any">All Roles</option>
          <option value="director">Directors</option>
          <option value="writer">Writers</option>
          <option value="creator">Creators</option>
          <option value="composer">Composers</option>
          <option value="cinematographer">Cinematographers</option>
          <option value="actor">Actors</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {people.map((p) => (
          <button
            key={p.personId}
            type="button"
            onClick={() => setSearchParams({ id: String(p.personId) })}
            className="panel flex items-start justify-between p-3.5 text-left transition-colors hover:border-[var(--primary)]"
          >
            <div className="min-w-0">
              <h2 className="font-display truncate text-2xl text-[var(--on-surface)]">{p.name}</h2>
              <p className="mt-0.5 truncate font-mono-num text-[10px] uppercase text-[var(--on-surface-variant)]">
                {p.roles.map((r) => r.replace('_', ' ')).join(' · ')}
              </p>
            </div>
            <div className="shrink-0 pl-2 text-right font-mono-num">
              <div className="text-sm font-semibold text-[var(--primary-text)]">{p.titleCount} titles</div>
              <div className="text-[10px] text-[var(--on-surface-variant)]">avg {p.avgRating ?? '—'}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
