import type { Locale } from '@stukoapp/core';
import { getUiStrings } from '../uiText.js';

export interface DirtyController {
  dirty: boolean;
  save: () => Promise<boolean>;
}

interface UnsavedChangesModalProps {
  open: boolean;
  saving: boolean;
  locale: Locale;
  onSaveAndLeave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}

export function UnsavedChangesModal({
  open,
  saving,
  locale,
  onSaveAndLeave,
  onDiscard,
  onStay,
}: UnsavedChangesModalProps) {
  if (!open) return null;
  const ui = getUiStrings(locale);

  return (
    <div className="modal-backdrop no-print" role="dialog" aria-modal="true">
      <div className="modal-card">
        <h3>{ui.unsaved.title}</h3>
        <p style={{ margin: '0 0 18px', color: 'var(--muted)' }}>{ui.unsaved.message}</p>
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={onSaveAndLeave}
          >
            {ui.unsaved.saveAndLeave}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={saving}
            onClick={onDiscard}
          >
            {ui.unsaved.discard}
          </button>
          <button type="button" className="btn" disabled={saving} onClick={onStay}>
            {ui.unsaved.stay}
          </button>
        </div>
      </div>
    </div>
  );
}
