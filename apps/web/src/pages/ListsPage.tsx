import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { DEFAULT_FILTER, formatDsl, parseDsl } from '@watchindex/shared';
import { api, type PersonalList, type SavedShelf } from '../lib/api';
import { useApp } from '../theme';
import { TitleCard } from '../components/TitleCard';
import { ShelfDialog } from '../components/ShelfDialog';

export const ListsPage: React.FC = () => {
  const { notify, country } = useApp();
  const [lists, setLists] = useState<PersonalList[]>([]);
  const [shelves, setShelves] = useState<SavedShelf[]>([]);
  const [listName, setListName] = useState('');
  const [listDesc, setListDesc] = useState('');
  const [shelfName, setShelfName] = useState('');
  const [shelfDsl, setShelfDsl] = useState('kind:movie genre:comedy,rom-com max:100 lang:en');
  const [renamingShelf, setRenamingShelf] = useState<SavedShelf | null>(null);
  const [confirmRemoveShelfId, setConfirmRemoveShelfId] = useState<string | null>(null);
  const [confirmRemoveListId, setConfirmRemoveListId] = useState<string | null>(null);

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
      await api.createList({ name: listName.trim(), description: listDesc.trim() });
      setListName('');
      setListDesc('');
      notify('Created private list.');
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
      notify('Saved Smart Shelf.');
      await load();
    } catch {
      notify('Could not create Smart Shelf.');
    }
  };

  const handleRemoveShelf = async (filterId: string) => {
    try {
      await api.deleteSavedFilter(filterId);
      setConfirmRemoveShelfId(null);
      notify('Removed Smart Shelf.');
      await load();
    } catch {
      notify('Could not remove shelf.');
    }
  };

  const handleRemoveList = async (listId: string) => {
    try {
      await api.deleteList(listId);
      setConfirmRemoveListId(null);
      notify('Deleted list.');
      await load();
    } catch {
      notify('Could not delete list.');
    }
  };

  return (
    <div className="space-y-9">
      <div className="surface-backing border-b border-[var(--outline-variant)] pb-4">
        <h1 className="font-display text-3xl">Lists & Smart Shelves</h1>
        <p className="mt-1 text-sm text-[var(--on-surface-variant)]">
          Private watchlists paired with live, auto-updating Smart Shelves that reopen your exact filter settings.
        </p>
      </div>

      {/* Smart Shelves */}
      <section className="space-y-4">
        <div className="surface-backing inline-flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--primary-text)]" />
          <h2 className="font-display text-2xl">My Smart Shelves</h2>
        </div>

        <form onSubmit={(e) => void createShelf(e)} className="panel grid grid-cols-1 gap-2.5 p-3.5 md:grid-cols-[220px_minmax(0,1fr)_auto]">
          <input
            value={shelfName}
            onChange={(e) => setShelfName(e.target.value)}
            placeholder="Shelf name…"
            className="wi-input px-3 py-2 text-sm"
          />
          <input
            value={shelfDsl}
            onChange={(e) => setShelfDsl(e.target.value)}
            placeholder="Filter query (e.g. kind:anime imdb>=8.2)"
            className="wi-input px-3 py-2 text-sm"
          />
          <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Save Shelf
          </button>
        </form>

        {shelves.length === 0 ? (
          <div className="panel p-5 text-sm text-[var(--on-surface-variant)]">
            No saved shelves yet. Create one above or click <strong className="text-[var(--on-surface)]">Save Shelf</strong> in Explorer.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {shelves.map((sh) => {
              const dsl = formatDsl(sh.queryAst);
              const isConfirming = confirmRemoveShelfId === sh.filterId;
              return (
                <div key={sh.filterId} className="panel flex flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/explore?shelf=${encodeURIComponent(sh.filterId)}`}
                        className="font-display text-lg text-[var(--on-surface)] hover:text-[var(--primary-text)]"
                      >
                        {sh.name}
                      </Link>
                      <span className="shrink-0 rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--primary-text)]">
                        {sh.count.toLocaleString()} {sh.count === 1 ? 'title' : 'titles'}
                      </span>
                    </div>
                    {sh.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--on-surface-variant)]">{sh.description}</p>
                    )}
                    <p className="mt-2 truncate text-[11px] text-[var(--on-surface-variant)]">
                      {dsl || 'Default catalog view'}
                    </p>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--outline-variant)] pt-2.5">
                    <Link
                      to={`/explore?shelf=${encodeURIComponent(sh.filterId)}`}
                      className="text-xs font-semibold text-[var(--primary-text)] hover:underline"
                    >
                      Open in Explorer →
                    </Link>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRemoveShelf(sh.filterId)}
                          className="rounded-[7px] border border-[var(--error-border)] bg-[var(--error-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--error)]"
                        >
                          Confirm remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveShelfId(null)}
                          className="btn-ghost px-2 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setRenamingShelf(sh)}
                          aria-label={`Rename ${sh.name}`}
                          className="btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                        >
                          <Pencil className="h-3 w-3" /> Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveShelfId(sh.filterId)}
                          aria-label={`Remove ${sh.name}`}
                          className="btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[var(--on-surface-variant)] hover:text-[var(--error)]"
                        >
                          <Trash2 className="h-3 w-3" /> Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Private Curated Lists */}
      <section className="space-y-4">
        <div className="surface-backing inline-flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-[var(--primary-text)]" />
          <h2 className="font-display text-2xl">My Lists</h2>
        </div>

        <form onSubmit={(e) => void createList(e)} className="panel grid grid-cols-1 gap-2.5 p-3.5 md:grid-cols-[220px_minmax(0,1fr)_auto]">
          <input
            value={listName}
            onChange={(e) => setListName(e.target.value)}
            placeholder="New list name…"
            className="wi-input px-3 py-2 text-sm"
          />
          <input
            value={listDesc}
            onChange={(e) => setListDesc(e.target.value)}
            placeholder="Short note about this private list…"
            className="wi-input px-3 py-2 text-sm"
          />
          <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Create List
          </button>
        </form>

        <div className="space-y-4">
          {lists.map((lst) => {
            const isConfirmingList = confirmRemoveListId === lst.listId;
            return (
              <div key={lst.listId} className="panel p-4">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-[var(--outline-variant)] pb-3">
                  <div>
                    <h3 className="font-display text-xl text-[var(--on-surface)]">{lst.name}</h3>
                    <p className="mt-0.5 text-xs text-[var(--on-surface-variant)]">
                      {lst.description || 'Private watchlist'} · <span className="tabular-nums">{lst.itemCount} {lst.itemCount === 1 ? 'title' : 'titles'}</span>
                    </p>
                  </div>
                  {isConfirmingList ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleRemoveList(lst.listId)}
                        className="rounded-[7px] border border-[var(--error-border)] bg-[var(--error-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--error)]"
                      >
                        Confirm remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveListId(null)}
                        className="btn-ghost px-2.5 py-1 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remove list ${lst.name}`}
                      onClick={() => setConfirmRemoveListId(lst.listId)}
                      className="btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[var(--on-surface-variant)] hover:text-[var(--error)]"
                    >
                      <Trash2 className="h-3 w-3" /> Remove
                    </button>
                  )}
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
            );
          })}
          {lists.length === 0 && (
            <div className="panel p-5 text-sm text-[var(--on-surface-variant)]">
              No private lists yet. Create one above to start curating.
            </div>
          )}
        </div>
      </section>

      <ShelfDialog
        open={Boolean(renamingShelf)}
        mode="rename"
        initialName={renamingShelf?.name ?? ''}
        initialDescription={renamingShelf?.description ?? ''}
        onClose={() => setRenamingShelf(null)}
        onSubmit={async ({ name, description }) => {
          if (!renamingShelf) return;
          await api.updateSavedFilter(renamingShelf.filterId, { name, description });
          notify(`Renamed shelf to "${name}"`);
          await load();
        }}
      />
    </div>
  );
};
