import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Plus, Sparkles, Trash2 } from 'lucide-react';
import { DEFAULT_FILTER, formatDsl, parseDsl } from '@watchindex/shared';
import { api, type HouseholdList, type SavedShelf } from '../lib/api';
import { useApp } from '../theme';
import { TitleCard } from '../components/TitleCard';

export const ListsPage: React.FC = () => {
  const { notify, country } = useApp();
  const [lists, setLists] = useState<HouseholdList[]>([]);
  const [shelves, setShelves] = useState<SavedShelf[]>([]);
  const [listName, setListName] = useState('');
  const [listDesc, setListDesc] = useState('');
  const [shelfName, setShelfName] = useState('');
  const [shelfDsl, setShelfDsl] = useState('kind:movie genre:comedy,rom-com max:100 lang:en');

  const load = async () => {
    try {
      const [lRes, sRes] = await Promise.all([api.getLists(), api.getSavedFilters()]);
      setLists(lRes.lists);
      setShelves(sRes.savedFilters);
    } catch {
      notify('Could not load lists and smart shelves.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listName.trim()) return;
    try {
      await api.createList({ name: listName.trim(), description: listDesc.trim(), visibility: 'shared' });
      setListName('');
      setListDesc('');
      notify('Created shared household list');
      await load();
    } catch {
      notify('Could not create list.');
    }
  };

  const createShelf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shelfName.trim()) return;
    try {
      const ast = parseDsl(shelfDsl, { ...DEFAULT_FILTER, country });
      await api.createSavedFilter({
        name: shelfName.trim(),
        description: shelfDsl.trim(),
        queryAst: ast,
        isPinned: true,
      });
      setShelfName('');
      notify('Created Smart Shelf');
      await load();
    } catch {
      notify('Could not create Smart Shelf.');
    }
  };

  return (
    <div className="space-y-10">
      <div className="border-b border-[var(--outline-variant)] pb-4">
        <h1 className="font-display text-4xl">Lists & Smart Shelves</h1>
        <p className="mt-1 text-xs text-[var(--on-surface-variant)]">
          Static household watchlists paired with live, auto-updating Smart Shelves powered by WatchIndex DSL queries.
        </p>
      </div>

      {/* Smart Shelves */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--primary-text)]" />
          <h2 className="font-display text-3xl">Smart Shelves</h2>
        </div>

        <form onSubmit={(e) => void createShelf(e)} className="panel grid grid-cols-1 gap-2 p-3 md:grid-cols-[200px_minmax(0,1fr)_auto]">
          <input
            value={shelfName}
            onChange={(e) => setShelfName(e.target.value)}
            placeholder="Shelf name..."
            className="wi-input px-2.5 py-2 text-xs"
          />
          <input
            value={shelfDsl}
            onChange={(e) => setShelfDsl(e.target.value)}
            placeholder="DSL query (e.g. kind:anime imdb>=8.2)"
            className="wi-input px-2.5 py-2 font-mono-num text-xs"
          />
          <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Save Shelf
          </button>
        </form>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {shelves.map((sh) => {
            const dsl = formatDsl(sh.queryAst);
            return (
              <div key={sh.filterId} className="panel flex flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/explore?q=${encodeURIComponent(dsl)}`} className="font-display text-xl text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                      {sh.name}
                    </Link>
                    <button
                      type="button"
                      aria-label={`Delete ${sh.name}`}
                      onClick={() => void api.deleteSavedFilter(sh.filterId).then(() => { notify('Deleted shelf'); void load(); })}
                      className="text-[var(--on-surface-variant)] hover:text-[var(--error)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 font-mono-num text-[10px] text-[var(--on-surface-variant)]">by {sh.ownerName}</p>
                  <p className="mt-1.5 text-xs text-[var(--on-surface-variant)]">{sh.description}</p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--outline-variant)] pt-2">
                  <code className="truncate font-mono-num text-[10px] text-[var(--primary-text)]">{dsl || 'all'}</code>
                  <Link to={`/explore?q=${encodeURIComponent(dsl)}`} className="shrink-0 font-mono-num text-[10px] uppercase text-[var(--on-surface)] hover:text-[var(--primary-text)]">
                    Open →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Shared Curated Lists */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-[var(--primary-text)]" />
          <h2 className="font-display text-3xl">Curated Household Lists</h2>
        </div>

        <form onSubmit={(e) => void createList(e)} className="panel grid grid-cols-1 gap-2 p-3 md:grid-cols-[220px_minmax(0,1fr)_auto]">
          <input
            value={listName}
            onChange={(e) => setListName(e.target.value)}
            placeholder="New list name..."
            className="wi-input px-2.5 py-2 text-xs"
          />
          <input
            value={listDesc}
            onChange={(e) => setListDesc(e.target.value)}
            placeholder="Short note about this screening list..."
            className="wi-input px-2.5 py-2 text-xs"
          />
          <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Create List
          </button>
        </form>

        <div className="space-y-5">
          {lists.map((lst) => (
            <div key={lst.listId} className="panel p-4">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-[var(--outline-variant)] pb-2.5">
                <div>
                  <h3 className="font-display text-2xl text-[var(--on-surface)]">{lst.name}</h3>
                  <p className="text-xs text-[var(--on-surface-variant)]">
                    {lst.description || 'Shared screening list'} · <span className="font-mono-num">{lst.itemCount} titles</span> · curated by {lst.ownerName}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete list ${lst.name}`}
                  onClick={() => void api.deleteList(lst.listId).then(() => { notify('Deleted list'); void load(); })}
                  className="btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[var(--on-surface-variant)] hover:text-[var(--error)]"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
              {lst.items.length > 0 ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {lst.items.map((t) => (
                    <TitleCard key={t.uid} title={t} variant="compact" onUpdated={() => void load()} />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--on-surface-variant)]">
                  Empty list — add titles from any Title Detail page.
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
