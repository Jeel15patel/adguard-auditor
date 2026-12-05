'use client';

import { GitCompareArrows, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { AuditResult } from '@/lib/types/audit';

interface HistoryDrawerProps {
  isOpen: boolean;
  history: AuditResult[];
  activeResultId?: string;
  onClose: () => void;
  onSelectEntry: (entry: AuditResult) => void;
  onCompareEntry?: (entry: AuditResult) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
}

function getScoreBadgeClasses(score: number): string {
  if (score >= 80) {
    return 'bg-[var(--status-pass-bg)] text-[var(--status-pass-fg)]';
  }
  if (score >= 50) {
    return 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]';
  }
  return 'bg-[var(--status-fail-bg)] text-[var(--status-fail-fg)]';
}

export function HistoryDrawer({
  isOpen,
  history,
  activeResultId,
  onClose,
  onSelectEntry,
  onCompareEntry,
  onDeleteEntry,
  onClearAll,
  returnFocusRef,
}: HistoryDrawerProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setConfirmClear(false);
        onClose();
        returnFocusRef.current?.focus();
        return;
      }

      if (event.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, returnFocusRef]);

  if (!isOpen) {
    return null;
  }

  const handleClose = () => {
    setConfirmClear(false);
    onClose();
    returnFocusRef.current?.focus();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="fixed inset-0 bg-black/40"
      />
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-drawer-title"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2
              id="history-drawer-title"
              className="font-display text-base font-semibold text-[var(--text-primary)]"
            >
              Recent Audits ({history.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Saved locally in your browser.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {history.length > 0 && (
              confirmClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="rounded-md bg-[var(--status-fail-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-fail-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                >
                  Confirm clear?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                >
                  Clear All
                </button>
              )
            )}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label="Close recent audits drawer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {history.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No saved audits yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Run a URL scan or preset audit to save snapshots here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {history.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-stretch gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 transition-colors hover:border-[var(--border-input)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectEntry(entry);
                      setConfirmClear(false);
                      onClose();
                      returnFocusRef.current?.focus();
                    }}
                    className="flex min-w-0 flex-1 flex-col gap-1.5 rounded p-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono-code rounded px-2 py-0.5 text-xs font-bold tabular-nums ${getScoreBadgeClasses(
                          entry.overallScore
                        )}`}
                      >
                        {entry.overallScore}/100 · {entry.grade}
                      </span>
                      <span className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[11px] font-medium uppercase text-[var(--text-secondary)]">
                        {entry.mode}
                      </span>
                    </div>
                    <p
                      className="font-mono-code truncate text-xs font-medium text-[var(--text-primary)]"
                      title={entry.metadata.target}
                    >
                      {entry.metadata.target}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {entry.pixels.length} pixel(s) ·{' '}
                      {new Date(entry.metadata.auditedAt).toLocaleString(
                        undefined,
                        { dateStyle: 'short', timeStyle: 'short' }
                      )}
                    </p>
                  </button>

                  {activeResultId &&
                    activeResultId !== entry.id &&
                    onCompareEntry && (
                      <button
                        type="button"
                        onClick={() => {
                          onCompareEntry(entry);
                          setConfirmClear(false);
                          onClose();
                          returnFocusRef.current?.focus();
                        }}
                        aria-label={`Compare current audit with ${entry.metadata.target}`}
                        title="Compare with current audit"
                        className="inline-flex w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--accent-link)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                      >
                        <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    aria-label={`Delete audit for ${entry.metadata.target}`}
                    className="inline-flex w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--status-fail-bg)] hover:text-[var(--status-fail-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
