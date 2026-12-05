'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Gauge,
  Info,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Tag,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { ExportToolbar } from '@/components/ExportToolbar';
import type {
  AuditCategoryId,
  AuditResult,
  CategoryScore,
} from '@/lib/types/audit';

interface ScoreDashboardProps {
  result: AuditResult;
  selectedCategory: AuditCategoryId | 'all';
  onSelectCategory: (category: AuditCategoryId | 'all') => void;
  isLoading: boolean;
  onRescan: () => void;
  onAnnounce: (message: string) => void;
}

const CATEGORY_ORDER: readonly AuditCategoryId[] = [
  'tracking',
  'compliance',
  'seo',
  'performance',
];

const CATEGORY_ICONS: Record<AuditCategoryId, typeof Tag> = {
  tracking: Tag,
  compliance: ShieldCheck,
  seo: Eye,
  performance: Gauge,
};

function getScoreTone(score: number) {
  if (score >= 80) {
    return {
      stroke: 'var(--gauge-pass)',
      bar: 'bg-[var(--gauge-pass)]',
      badgeBg: 'bg-[var(--status-pass-bg)]',
      badgeFg: 'text-[var(--status-pass-fg)]',
    };
  }
  if (score >= 50) {
    return {
      stroke: 'var(--gauge-warn)',
      bar: 'bg-[var(--gauge-warn)]',
      badgeBg: 'bg-[var(--status-warn-bg)]',
      badgeFg: 'text-[var(--status-warn-fg)]',
    };
  }
  return {
    stroke: 'var(--gauge-fail)',
    bar: 'bg-[var(--gauge-fail)]',
    badgeBg: 'bg-[var(--status-fail-bg)]',
    badgeFg: 'text-[var(--status-fail-fg)]',
  };
}

function renderVerdictBadge(result: AuditResult) {
  if (result.verdict === 'ad-ready') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--status-pass-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-pass-fg)]">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        Grade {result.grade} · Ad-Ready
      </span>
    );
  }
  if (result.verdict === 'needs-attention') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--status-warn-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-warn-fg)]">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Grade {result.grade} · Needs Attention
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--status-fail-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-fail-fg)]">
      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
      Grade {result.grade} · High Risk
    </span>
  );
}

function buildExecutiveTakeaway(result: AuditResult): string {
  const totalFails = Object.values(result.categories).reduce(
    (sum, cat) => sum + cat.counts.fail,
    0
  );
  const totalWarns = Object.values(result.categories).reduce(
    (sum, cat) => sum + cat.counts.warn,
    0
  );

  if (totalFails === 0 && totalWarns === 0) {
    return 'All pixel, compliance, SEO, and accessibility checks passed with zero issues.';
  }
  return `Found ${totalFails} critical issue(s) and ${totalWarns} warning(s) across ${result.pixels.length} detected tracking signal(s).`;
}

export function ScoreDashboard({
  result,
  selectedCategory,
  onSelectCategory,
  isLoading,
  onRescan,
  onAnnounce,
}: ScoreDashboardProps) {
  const [showFullTarget, setShowFullTarget] = useState(false);
  const [dismissedPsiNotice, setDismissedPsiNotice] = useState(false);

  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (result.overallScore / 100) * circumference;
  const tone = getScoreTone(result.overallScore);
  const isLongTarget = result.metadata.target.length > 64;

  const formattedTimestamp = new Date(result.metadata.auditedAt).toLocaleString(
    undefined,
    { dateStyle: 'medium', timeStyle: 'short' }
  );

  return (
    <section aria-labelledby="results-heading" className="space-y-4">
      {/* Overview Telemetry Card */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center min-w-0 flex-1">
            {/* Circular Score Ring */}
            <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
              <svg
                className="h-28 w-28 -rotate-90"
                viewBox="0 0 112 112"
                role="img"
                aria-label={`Overall readiness score ${result.overallScore} out of 100`}
              >
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="9"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke={tone.stroke}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              </svg>
              <div
                aria-hidden="true"
                className="absolute inset-0 flex flex-col items-center justify-center"
              >
                <span className="font-display text-3xl font-bold leading-none tabular-nums text-[var(--text-primary)]">
                  {result.overallScore}
                </span>
                <span className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  / 100
                </span>
              </div>
            </div>

            {/* Metadata Stack */}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {renderVerdictBadge(result)}
                <span className="rounded-md bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                  {result.mode === 'url' ? 'Live URL' : 'HTML Snippet'}
                </span>
                {result.metadata.isShopifyDetected && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--status-pass-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-pass-fg)]">
                    <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                    Shopify Detected
                  </span>
                )}
              </div>

              <div>
                <h2 id="results-heading" className="sr-only">
                  Audit Results Summary
                </h2>
                <p
                  className={`font-mono-code text-sm font-semibold text-[var(--text-primary)] ${
                    showFullTarget ? 'break-all' : 'truncate'
                  }`}
                  title={result.metadata.target}
                >
                  {result.metadata.target}
                </p>
                {isLongTarget && (
                  <button
                    type="button"
                    onClick={() => setShowFullTarget((prev) => !prev)}
                    className="mt-0.5 text-xs font-medium text-[var(--accent-link)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    {showFullTarget ? 'Collapse URL' : 'Show full URL'}
                  </button>
                )}
              </div>

              <p className="text-sm text-[var(--text-secondary)]">
                {buildExecutiveTakeaway(result)}
              </p>

              <p className="font-mono-code text-[11px] text-[var(--text-secondary)]">
                Audited {formattedTimestamp} · {(result.metadata.htmlBytes / 1024).toFixed(1)} KB HTML ·{' '}
                {result.metadata.durationMs}ms
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <ExportToolbar
              result={result}
              isLoading={isLoading}
              onRescan={onRescan}
              onAnnounce={onAnnounce}
            />
          </div>
        </div>

        {/* Live PageSpeed Insights Bar / Graceful Partial Notice */}
        {result.pageSpeed.status === 'ok' && (
          <div className="mt-5 grid grid-cols-2 gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3 sm:grid-cols-5">
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Mobile PSI Score
              </span>
              <span className="font-mono-code text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {result.pageSpeed.performanceScore ?? 'N/A'}/100
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                LCP
              </span>
              <span className="font-mono-code text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {result.pageSpeed.lcpMs !== undefined ? `${result.pageSpeed.lcpMs} ms` : 'N/A'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                CLS
              </span>
              <span className="font-mono-code text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {result.pageSpeed.cls ?? 'N/A'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                FCP
              </span>
              <span className="font-mono-code text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {result.pageSpeed.fcpMs !== undefined ? `${result.pageSpeed.fcpMs} ms` : 'N/A'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                INP
              </span>
              <span className="font-mono-code text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {result.pageSpeed.inpMs !== undefined ? `${result.pageSpeed.inpMs} ms` : 'N/A'}
              </span>
            </div>
          </div>
        )}

        {result.mode === 'url' &&
          result.pageSpeed.status !== 'ok' &&
          !dismissedPsiNotice && (
            <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[var(--status-warn-fg)]/25 bg-[var(--status-warn-bg)] px-3 py-2.5 text-xs text-[var(--status-warn-fg)]">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  <span className="font-semibold">Live PageSpeed metrics skipped: </span>
                  {result.pageSpeed.reason ??
                    'Static HTML, tracking pixel, and compliance checks completed normally.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDismissedPsiNotice(true)}
                aria-label="Dismiss PageSpeed notice"
                className="rounded p-0.5 hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
      </div>

      {/* 4 Interactive Category Score Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CATEGORY_ORDER.map((categoryId) => {
          const category: CategoryScore = result.categories[categoryId];
          const Icon = CATEGORY_ICONS[categoryId];
          const catTone = getScoreTone(category.score);
          const isActive = selectedCategory === categoryId;

          return (
            <button
              key={categoryId}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                onSelectCategory(isActive ? 'all' : categoryId)
              }
              className={`group flex flex-col justify-between rounded-lg border bg-[var(--bg-surface)] p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)] ${
                isActive
                  ? 'border-2 border-[var(--accent-link)]'
                  : 'border-[var(--border-subtle)] hover:border-[var(--border-input)]'
              }`}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--bg-surface-muted)] text-[var(--text-primary)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="font-display block text-sm font-semibold text-[var(--text-primary)]">
                      {category.label}
                    </span>
                    <span className="block text-[11px] text-[var(--text-secondary)]">
                      Weight {Math.round(category.weight * 100)}%
                    </span>
                  </span>
                </div>
                <span className="font-mono-code text-base font-bold tabular-nums text-[var(--text-primary)]">
                  {category.score}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">
                    /100
                  </span>
                </span>
              </div>

              <div className="mt-4 space-y-2 w-full">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                  <div
                    className={`h-full rounded-full ${catTone.bar}`}
                    style={{ width: `${category.score}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-[var(--status-pass-fg)]" aria-hidden="true" />
                    {category.counts.pass} pass · {category.counts.warn} warn · {category.counts.fail} fail
                  </span>
                  <span className="font-medium text-[var(--accent-link)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    {isActive ? 'Clear' : 'Filter'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
