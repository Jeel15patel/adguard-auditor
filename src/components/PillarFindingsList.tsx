'use client';

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type {
  AuditCategoryId,
  AuditCheck,
  AuditCheckStatus,
  AuditResult,
} from '@/lib/types/audit';

interface PillarFindingsListProps {
  result: AuditResult;
  selectedCategory: AuditCategoryId | 'all';
  onSelectCategory: (category: AuditCategoryId | 'all') => void;
  onAnnounce: (message: string) => void;
}

type StatusFilter = 'all' | AuditCheckStatus;

const SEVERITY_ORDER: Record<AuditCheckStatus, number> = {
  fail: 0,
  warn: 1,
  pass: 2,
};

const CATEGORY_LABELS: Record<AuditCategoryId, string> = {
  tracking: 'Tracking & Pixels',
  compliance: 'Ad Compliance & Trust',
  seo: 'Mobile, SEO & OpenGraph',
  performance: 'Performance & A11y Hints',
};

function getInitialExpandedId(result: AuditResult): Set<string> {
  const allChecks = Object.values(result.categories).flatMap((cat) => cat.checks);
  const firstFail = allChecks.find((c) => c.status === 'fail');
  const firstWarn = allChecks.find((c) => c.status === 'warn');
  const target = firstFail ?? firstWarn ?? allChecks[0];
  return target ? new Set([target.id]) : new Set();
}

function StatusBadge({ status }: { status: AuditCheckStatus }) {
  if (status === 'fail') {
    return (
      <span className="inline-flex w-[68px] shrink-0 items-center justify-center gap-1 rounded-md bg-[var(--status-fail-bg)] px-2 py-0.5 text-[11px] font-bold uppercase text-[var(--status-fail-fg)]">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        FAIL
      </span>
    );
  }
  if (status === 'warn') {
    return (
      <span className="inline-flex w-[68px] shrink-0 items-center justify-center gap-1 rounded-md bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-bold uppercase text-[var(--status-warn-fg)]">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        WARN
      </span>
    );
  }
  return (
    <span className="inline-flex w-[68px] shrink-0 items-center justify-center gap-1 rounded-md bg-[var(--status-pass-bg)] px-2 py-0.5 text-[11px] font-bold uppercase text-[var(--status-pass-fg)]">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      PASS
    </span>
  );
}

export function PillarFindingsList({
  result,
  selectedCategory,
  onSelectCategory,
  onAnnounce,
}: PillarFindingsListProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    getInitialExpandedId(result)
  );
  const [copiedCheckId, setCopiedCheckId] = useState<string | null>(null);
  const [copiedSnippetId, setCopiedSnippetId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const allChecks = useMemo(() => {
    const checks = Object.values(result.categories).flatMap((c) => c.checks);
    return [...checks].sort((a, b) => SEVERITY_ORDER[a.status] - SEVERITY_ORDER[b.status]);
  }, [result]);

  const counts = useMemo(() => {
    const base = selectedCategory === 'all'
      ? allChecks
      : allChecks.filter((c) => c.category === selectedCategory);
    return {
      all: base.length,
      fail: base.filter((c) => c.status === 'fail').length,
      warn: base.filter((c) => c.status === 'warn').length,
      pass: base.filter((c) => c.status === 'pass').length,
    };
  }, [allChecks, selectedCategory]);

  const filteredChecks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allChecks.filter((check) => {
      if (selectedCategory !== 'all' && check.category !== selectedCategory) {
        return false;
      }
      if (statusFilter !== 'all' && check.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = `${check.title} ${check.summary} ${check.remediation} ${check.evidence.join(' ')}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [allChecks, selectedCategory, statusFilter, searchQuery]);

  const toggleCheck = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedIds(new Set(filteredChecks.map((c) => c.id)));
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const handleResetFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
    onSelectCategory('all');
  };

  const handleCopyEvidence = async (check: AuditCheck) => {
    const text = check.evidence.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCheckId(check.id);
      onAnnounce(`Copied evidence for ${check.title}.`);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedCheckId(null), 2000);
    } catch {
      onAnnounce('Clipboard unavailable.');
    }
  };

  const handleCopySnippet = async (check: AuditCheck) => {
    if (!check.fixSnippet) return;
    try {
      await navigator.clipboard.writeText(check.fixSnippet.code);
      setCopiedSnippetId(check.id);
      onAnnounce(`Copied fix snippet for ${check.title}.`);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedSnippetId(null), 2000);
    } catch {
      onAnnounce('Clipboard unavailable.');
    }
  };

  const filterButtons: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'fail', label: 'Fail', count: counts.fail },
    { id: 'warn', label: 'Warn', count: counts.warn },
    { id: 'pass', label: 'Pass', count: counts.pass },
  ];

  return (
    <section
      aria-labelledby="findings-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="findings-heading"
            className="font-display text-base font-semibold text-[var(--text-primary)]"
          >
            Detailed Compliance &amp; Engineering Checks
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Showing {filteredChecks.length} of {allChecks.length} checks, prioritized by severity.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleExpandAll}
            className="rounded px-2 py-1 font-medium text-[var(--accent-link)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
          >
            Expand All
          </button>
          <span className="text-[var(--border-subtle)]" aria-hidden="true">
            |
          </span>
          <button
            type="button"
            onClick={handleCollapseAll}
            className="rounded px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div
          role="group"
          aria-label="Filter checks by status"
          className="flex flex-wrap gap-1.5"
        >
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              aria-pressed={statusFilter === btn.id}
              onClick={() => setStatusFilter(btn.id)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)] ${
                statusFilter === btn.id
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-input)]'
              }`}
            >
              <span>{btn.label}</span>
              <span className="font-mono-code opacity-80 tabular-nums">
                ({btn.count})
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-[180px]">
            <label htmlFor="category-filter-select" className="sr-only">
              Filter by category
            </label>
            <select
              id="category-filter-select"
              value={selectedCategory}
              onChange={(e) =>
                onSelectCategory(e.target.value as AuditCategoryId | 'all')
              }
              className="min-h-[38px] w-full rounded-md border border-[var(--border-input)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
            >
              <option value="all">All Categories</option>
              <option value="tracking">Tracking &amp; Pixels</option>
              <option value="compliance">Ad Compliance &amp; Trust</option>
              <option value="seo">Mobile, SEO &amp; OpenGraph</option>
              <option value="performance">Performance &amp; A11y Hints</option>
            </select>
          </div>

          <div className="relative flex-1 sm:w-64">
            <label htmlFor="check-search-input" className="sr-only">
              Filter checks by keyword
            </label>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              id="check-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by rule, pixel, or script..."
              className="min-h-[38px] w-full rounded-md border border-[var(--border-input)] bg-[var(--bg-surface)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
            />
          </div>
        </div>
      </div>

      {/* Check Accordion Rows */}
      {filteredChecks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 px-4 py-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No checks match current filters
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Clear your search term or reset category and severity filters.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)]">
          {filteredChecks.map((check) => {
            const isExpanded = expandedIds.has(check.id);
            const triggerId = `trigger-${check.id}`;
            const panelId = `panel-${check.id}`;

            return (
              <div key={check.id} className="bg-[var(--bg-surface)]">
                <button
                  id={triggerId}
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => toggleCheck(check.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--bg-surface-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-link)]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <StatusBadge status={check.status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {check.title}
                        </span>
                        <span className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          {CATEGORY_LABELS[check.category]}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                        {check.summary}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono-code hidden text-xs font-medium tabular-nums text-[var(--text-secondary)] sm:inline">
                      {check.earnedPoints}/{check.maxPoints} pts
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[var(--text-secondary)] transition-transform duration-150 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/35 px-4 py-4 text-xs"
                  >
                    <div>
                      <h4 className="font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                        Summary &amp; Remediation
                      </h4>
                      <p className="mt-1 text-sm text-[var(--text-primary)]">
                        {check.summary}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          Fix:{' '}
                        </span>
                        {check.remediation}
                      </p>
                    </div>

                    {check.evidence.length > 0 && (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <h4 className="font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                            Detected Evidence
                          </h4>
                          <button
                            type="button"
                            onClick={() => handleCopyEvidence(check)}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--accent-link)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                          >
                            {copiedCheckId === check.id ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            {copiedCheckId === check.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre className="font-mono-code overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-[11px] leading-relaxed text-[var(--text-primary)]">
                          {check.evidence.join('\n')}
                        </pre>
                      </div>
                    )}

                    {check.fixSnippet && (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <h4 className="font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                            Ready-to-Paste Fix ({check.fixSnippet.label})
                          </h4>
                          <button
                            type="button"
                            onClick={() => handleCopySnippet(check)}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--accent-link)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                          >
                            {copiedSnippetId === check.id ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            {copiedSnippetId === check.id ? 'Copied Snippet' : 'Copy Fix'}
                          </button>
                        </div>
                        <pre className="font-mono-code overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-[11px] leading-relaxed text-[var(--text-primary)]">
                          {check.fixSnippet.code}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
