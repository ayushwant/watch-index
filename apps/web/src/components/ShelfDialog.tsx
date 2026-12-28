import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface ShelfDialogProps {
  open: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  initialDescription?: string;
  onClose: () => void;
  onSubmit: (values: { name: string; description: string }) => Promise<void>;
}

export const ShelfDialog: React.FC<ShelfDialogProps> = ({
  open,
  mode,
  initialName = '',
  initialDescription = '',
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName(initialName);
      setDescription(initialDescription);
      setError('');
    }
  }, [open, initialName, initialDescription]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name for this shelf.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit({ name: trimmed, description: description.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save shelf.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="wi-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shelf-dialog-title"
        className="panel-elevated animate-enter w-full max-w-md p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 id="shelf-dialog-title" className="font-display text-xl text-[var(--on-surface)]">
            {mode === 'create' ? 'Save Smart Shelf' : 'Rename Smart Shelf'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="btn-ghost p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-[var(--on-surface)]">Shelf name</span>
            <input
              autoFocus
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Weeknight comedies under 100m"
              className="wi-input w-full px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-[var(--on-surface)]">Description</span>
            <input
              type="text"
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note about what this shelf finds"
              className="wi-input w-full px-3 py-2 text-sm"
            />
          </label>

          {error && <p className="text-xs text-[var(--error)]">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost px-3.5 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-4 py-2 text-xs disabled:opacity-50">
              {saving ? 'Saving…' : mode === 'create' ? 'Save Shelf' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
