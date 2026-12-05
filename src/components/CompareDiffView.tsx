'use client';

import { ArrowRight, GitCompareArrows, X } from 'lucide-react';

import type { AuditCategoryId, AuditResult } from '@/lib/types/audit';

interface CompareDiffViewProps {
  current: AuditResult;
  baseline: AuditResult;
  onClose: () => void;
}

const CATEGORY_ORDER: readonly AuditCategoryId[] = [
  'tracking',
  'compliance',
  'seo',
  'performance',
];

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

function getDeltaTone(delta: number): string {
  if (delta > 0) return 'text-[var(--status-pass-fg)] bg-[var(--status-pass-bg)]';
  if (delta < 0) return 'text-[var(--status-fail-fg)] bg-[var(--status-fail-bg)]';
  return 'text-[var(--text-secondary)] bg-[var(--bg-surface-muted)]';
}

export function CompareDiffView({
  current,
  baseline,
  onClose,
}: CompareDiffViewProps) {
  const overallDelta = current.overallScore - baseline.overallScore;

  const currentChecks = new Map(
    Object.values(current.categories)
      .flatMap((c) => c.checks)
      .map((c) => [c.id, c])
  );
  const baselineChecks = new Map(
    Object.values(baseline.categories)
      .flatMap((c) => c.checks)
      .map((c) => [c.id, c])
  );

  const resolved: string[] = [];
  const regressed: string[] = [];

  for (const [id, curr] of currentChecks.entries()) {
    const prev = baselineChecks.get(id);
    if (!prev) continue;
    if (prev.status !== 'pass' && curr.status === 'pass') {
      resolved.push(`${curr.title} (${prev.status.toUpperCase()} -> PASS)`);
    } else if (prev.status === 'pass' && curr.status !== 'pass') {
      regressed.push(`${curr.title} (PASS -> ${curr.status.toUpperCase()})`);
    }
  }

  const basePixelKeys = new Set(baseline.pixels.map((p) => `${p.vendor}:${p.id}`));
  const currPixelKeys = new Set(current.pixels.map((p) => `${p.vendor}:${p.id}`));
  const addedPixels = current.pixels.filter(
    (p) => !basePixelKeys.has(`${p.vendor}:${p.id}`)
  );
  const removedPixels = baseline.pixels.filter(
    (p) => !currPixelKeys.has(`${p.vendor}:${p.id}`)
  );

  return (
    <section
      aria-labelledby="compare-diff-heading"
      className="rounded-xl border-2 border-[var(--accent-link)] bg-[var(--bg-surface)] p-4 sm:p-6"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--bg-surface-muted)] text-[var(--accent-link)]">
            <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="compare-diff-heading"
              className="font-display text-base font-semibold text-[var(--text-primary)]"
            >
              Before vs. After Audit Comparison
            </h2>
            <p className="font-mono-code mt-0.5 text-xs text-[var(--text-secondary)]">
              Baseline: {baseline.metadata.target} ({baseline.overallScore}/100) <ArrowRight className="inline h-3 w-3" aria-hidden="true" /> Current: {current.metadata.target} ({current.overallScore}/100)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close comparison"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Overall + Category Deltas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
          <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
            Overall Delta
          </span>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono-code text-base font-bold tabular-nums text-[var(--text-primary)]">
              {baseline.overallScore} → {current.overallScore}
            </span>
            <span
              className={`font-mono-code rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ${getDeltaTone(
                overallDelta
              )}`}
            >
              {formatDelta(overallDelta)}
            </span>
          </div>
        </div>

        {CATEGORY_ORDER.map((catId) => {
          const prev = baseline.categories[catId];
          const curr = current.categories[catId];
          const delta = curr.score - prev.score;
          return (
            <div
              key={catId}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
            >
              <span className="block truncate text-[11px] font-medium text-[var(--text-secondary)]">
                {curr.label}
              </span>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="font-mono-code text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {prev.score} → {curr.score}
                </span>
                <span
                  className={`font-mono-code rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${getDeltaTone(
                    delta
                  )}`}
                >
                  {formatDelta(delta)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
          <h3 className="font-semibold text-[var(--status-pass-fg)]">
            Resolved Checks ({resolved.length})
          </h3>
          {resolved.length === 0 ? (
            <p className="mt-1 text-[var(--text-secondary)]">No newly passing checks.</p>
          ) : (
            <ul className="mt-1.5 space-y-1 text-[var(--text-primary)]">
              {resolved.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
          <h3 className="font-semibold text-[var(--status-fail-fg)]">
            Regressions ({regressed.length})
          </h3>
          {regressed.length === 0 ? (
            <p className="mt-1 text-[var(--text-secondary)]">Zero regressions detected.</p>
          ) : (
            <ul className="mt-1.5 space-y-1 text-[var(--text-primary)]">
              {regressed.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
          <h3 className="font-semibold text-[var(--text-primary)]">
            Pixel Changes (+{addedPixels.length} / -{removedPixels.length})
          </h3>
          {addedPixels.length === 0 && removedPixels.length === 0 ? (
            <p className="mt-1 text-[var(--text-secondary)]">Same pixel footprint.</p>
          ) : (
            <ul className="font-mono-code mt-1.5 space-y-1">
              {addedPixels.map((p) => (
                <li key={`add-${p.vendor}-${p.id}`} className="text-[var(--status-pass-fg)]">
                  + {p.vendor}: {p.id}
                </li>
              ))}
              {removedPixels.map((p) => (
                <li key={`rem-${p.vendor}-${p.id}`} className="text-[var(--status-fail-fg)]">
                  - {p.vendor}: {p.id}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
