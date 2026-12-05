'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Gauge,
  GitCompareArrows,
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
  isPsiLoading: boolean;
  historyCount: number;
  onOpenComparePicker: () => void;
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
    };
  }
  if (score >= 50) {
    return {
      stroke: 'var(--gauge-warn)',
      bar: 'bg-[var(--gauge-warn)]',
    };
  }
  return {
    stroke: 'var(--gauge-fail)',
    bar: 'bg-[var(--gauge-fail)]',
  };
}

function getMetricBadgeClass(
  value: number | undefined,
  goodMax: number,
  warnMax: number
): string {
  if (value === undefined) {
    return 'bg-[var(--bg-surface)] text-[var(--text-secondary)]';
  }
  if (value <= goodMax) {
    return 'bg-[var(--status-pass-bg)] text-[var(--status-pass-fg)]';
  }
  if (value <= warnMax) {
    return 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]';
  }
  return 'bg-[var(--status-fail-bg)] text-[var(--status-fail-fg)]';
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
  isPsiLoading,
  historyCount,
  onOpenComparePicker,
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

  const hasRedirected =
    Boolean(result.metadata.finalUrl) &&
    result.metadata.finalUrl !== result.metadata.target;

  return (
    <section aria-labelledby="results-heading" className="space-y-4">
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
                {result.metadata.robotsTxt && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                      result.metadata.robotsTxt.status.startsWith('blocked')
                        ? 'bg-[var(--status-fail-bg)] text-[var(--status-fail-fg)]'
                        : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
                    }`}
                  >
                    robots.txt: {result.metadata.robotsTxt.status.replace('_', ' ')}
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
                {hasRedirected && (
                  <p className="font-mono-code mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                    Final URL ({result.metadata.redirectCount ?? 0} hop): {result.metadata.finalUrl}
                  </p>
                )}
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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {historyCount > 1 && (
              <button
                type="button"
                data-print-hide="true"
                onClick={onOpenComparePicker}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
              >
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                Compare
              </button>
            )}
            <ExportToolbar
              result={result}
              isLoading={isLoading}
              onRescan={onRescan}
              onAnnounce={onAnnounce}
            />
          </div>
        </div>

        {/* SPA / Password Warning Banners */}
        {result.metadata.isLikelySpaShell && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--status-warn-fg)]/25 bg-[var(--status-warn-bg)] px-3 py-2.5 text-xs text-[var(--status-warn-fg)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Client-Rendered SPA Shell Detected: </span>
              The server returned a minimal JS mount shell (<code className="font-mono-code">#root / #__next</code>). Pixels and legal links injected purely after client hydration may not appear in static HTML.
            </p>
          </div>
        )}

        {/* Async PageSpeed Insights Loading State */}
        {isPsiLoading && (
          <div
            aria-busy="true"
            className="mt-4 flex items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-xs text-[var(--text-secondary)]"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--accent-link)]" />
            Fetching live mobile Google PageSpeed Insights &amp; Core Web Vitals (LCP, CLS, INP, TTFB)...
          </div>
        )}

        {/* Live PageSpeed Insights Bar + Thresholds + Opportunities */}
        {!isPsiLoading && result.pageSpeed.status === 'ok' && (
          <div className="mt-5 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Live Mobile Lighthouse &amp; Core Web Vitals
              </span>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {result.pageSpeed.cruxOverall && (
                  <span className="font-mono-code rounded bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                    CrUX Field: {result.pageSpeed.cruxOverall}
                  </span>
                )}
                {result.pageSpeed.accessibilityScore !== undefined && (
                  <span className="font-mono-code rounded bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                    A11y: {result.pageSpeed.accessibilityScore}/100
                  </span>
                )}
                {result.pageSpeed.seoScore !== undefined && (
                  <span className="font-mono-code rounded bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                    SEO: {result.pageSpeed.seoScore}/100
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-md bg-[var(--bg-surface)] p-2">
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  Mobile Perf
                </span>
                <span className="font-mono-code text-sm font-bold tabular-nums text-[var(--text-primary)]">
                  {result.pageSpeed.performanceScore ?? 'N/A'}/100
                </span>
              </div>

              <div
                className={`rounded-md p-2 ${getMetricBadgeClass(
                  result.pageSpeed.lcpMs,
                  2500,
                  4000
                )}`}
              >
                <span className="block text-[11px] opacity-85">LCP (≤2.5s)</span>
                <span className="font-mono-code text-sm font-bold tabular-nums">
                  {result.pageSpeed.lcpMs !== undefined
                    ? `${(result.pageSpeed.lcpMs / 1000).toFixed(2)}s`
                    : 'N/A'}
                </span>
              </div>

              <div
                className={`rounded-md p-2 ${getMetricBadgeClass(
                  result.pageSpeed.cls,
                  0.1,
                  0.25
                )}`}
              >
                <span className="block text-[11px] opacity-85">CLS (≤0.1)</span>
                <span className="font-mono-code text-sm font-bold tabular-nums">
                  {result.pageSpeed.cls ?? 'N/A'}
                </span>
              </div>

              <div
                className={`rounded-md p-2 ${getMetricBadgeClass(
                  result.pageSpeed.fcpMs,
                  1800,
                  3000
                )}`}
              >
                <span className="block text-[11px] opacity-85">FCP (≤1.8s)</span>
                <span className="font-mono-code text-sm font-bold tabular-nums">
                  {result.pageSpeed.fcpMs !== undefined
                    ? `${(result.pageSpeed.fcpMs / 1000).toFixed(2)}s`
                    : 'N/A'}
                </span>
              </div>

              <div
                className={`rounded-md p-2 ${getMetricBadgeClass(
                  result.pageSpeed.ttfbMs,
                  800,
                  1800
                )}`}
              >
                <span className="block text-[11px] opacity-85">TTFB (≤0.8s)</span>
                <span className="font-mono-code text-sm font-bold tabular-nums">
                  {result.pageSpeed.ttfbMs !== undefined
                    ? `${result.pageSpeed.ttfbMs} ms`
                    : 'N/A'}
                </span>
              </div>

              <div
                className={`rounded-md p-2 ${getMetricBadgeClass(
                  result.pageSpeed.tbtMs,
                  200,
                  600
                )}`}
              >
                <span className="block text-[11px] opacity-85">TBT (≤200ms)</span>
                <span className="font-mono-code text-sm font-bold tabular-nums">
                  {result.pageSpeed.tbtMs !== undefined
                    ? `${result.pageSpeed.tbtMs} ms`
                    : 'N/A'}
                </span>
              </div>
            </div>

            {result.pageSpeed.opportunities &&
              result.pageSpeed.opportunities.length > 0 && (
                <div className="border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Top Lighthouse Speed Opportunities:
                  </span>
                  <ul className="mt-1 flex flex-wrap gap-2">
                    {result.pageSpeed.opportunities.map((opp) => (
                      <li
                        key={opp.id}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--text-primary)]"
                      >
                        {opp.title}
                        {opp.savingsMs !== undefined && opp.savingsMs > 0
                          ? ` (~${opp.savingsMs} ms)`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
          </div>
        )}

        {!isPsiLoading &&
          result.mode === 'url' &&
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
                      Weight {Math.round(category.weight * 100)}% (+{category.weightedContribution} pts)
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
