'use client';

import {
  AlertCircle,
  Code2,
  History,
  RotateCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { CompareDiffView } from '@/components/CompareDiffView';
import { HistoryDrawer } from '@/components/HistoryDrawer';
import { PillarFindingsList } from '@/components/PillarFindingsList';
import { PixelInventoryTable } from '@/components/PixelInventoryTable';
import { ScanInputPanel } from '@/components/ScanInputPanel';
import { ScoreDashboard } from '@/components/ScoreDashboard';
import { SocialSerpPreview } from '@/components/SocialSerpPreview';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AUDIT_PRESETS } from '@/lib/presets';
import {
  clearAuditHistory,
  loadAuditHistory,
  removeAuditFromHistory,
  saveAuditToHistory,
} from '@/lib/storage/history';
import type {
  AuditApiResponse,
  AuditCategoryId,
  AuditMode,
  AuditPreset,
  AuditRequest,
  AuditResult,
  PageSpeedApiResponse,
} from '@/lib/types/audit';

const EMPTY_HISTORY: AuditResult[] = [];
const noopSubscribe = () => () => {};

function useClientHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

function AuditLoadingSkeleton({ onCancel }: { onCancel: () => void }) {
  return (
    <section
      aria-busy="true"
      aria-label="Audit in progress"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Fetching page markup, robots.txt, and evaluating compliance, pixel, SEO, and performance checks...
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
        >
          Cancel
        </button>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center animate-pulse">
          <div className="h-28 w-28 shrink-0 rounded-full bg-[var(--bg-surface-muted)]" />
          <div className="flex-1 space-y-2.5">
            <div className="h-5 w-44 rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-72 max-w-full rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-3.5 w-96 max-w-full rounded bg-[var(--bg-surface-muted)]" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 animate-pulse">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          />
        ))}
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6 animate-pulse">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="h-14 rounded-lg bg-[var(--bg-surface-muted)]"
          />
        ))}
      </div>
    </section>
  );
}

export function AuditorWorkspace() {
  const isHydrated = useClientHydrated();
  const [mode, setMode] = useState<AuditMode>('url');
  const [urlInput, setUrlInput] = useState('');
  const [htmlInput, setHtmlInput] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [includePageSpeed, setIncludePageSpeed] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [isPsiLoading, setIsPsiLoading] = useState(false);
  const [psiConfigured, setPsiConfigured] = useState<boolean | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<AuditResult | null>(null);
  const [compareBaseline, setCompareBaseline] = useState<AuditResult | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<
    AuditCategoryId | 'all'
  >('all');
  const [lastPayload, setLastPayload] = useState<AuditRequest | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const psiAbortRef = useRef<AbortController | null>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recentBtnRef = useRef<HTMLButtonElement | null>(null);

  const history = useMemo(() => {
    void historyVersion;
    return isHydrated ? loadAuditHistory() : EMPTY_HISTORY;
  }, [isHydrated, historyVersion]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    Promise.resolve()
      .then(() =>
        fetch('/api/pagespeed', {
          method: 'GET',
          signal: controller.signal,
        })
      )
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as { configured?: unknown };
        if (!cancelled && typeof json.configured === 'boolean') {
          setPsiConfigured(json.configured);
        }
      })
      .catch(() => {
        // Optional availability indicator; ignore network/abort errors.
      });

    return () => {
      cancelled = true;
      controller.abort();
      abortRef.current?.abort();
      psiAbortRef.current?.abort();
    };
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const fetchAsyncPageSpeed = useCallback(
    async (auditId: string, targetUrl: string) => {
      psiAbortRef.current?.abort();
      const psiController = new AbortController();
      psiAbortRef.current = psiController;
      setIsPsiLoading(true);

      try {
        const psiRes = await fetch('/api/pagespeed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl }),
          signal: psiController.signal,
        });
        if (psiAbortRef.current !== psiController) {
          return;
        }
        const psiBody = (await psiRes.json()) as PageSpeedApiResponse;
        if (psiAbortRef.current !== psiController || !psiBody.ok) {
          return;
        }
        setActiveResult((prev) => {
          if (!prev || prev.id !== auditId) return prev;
          const updated: AuditResult = { ...prev, pageSpeed: psiBody.data };
          saveAuditToHistory(updated);
          setHistoryVersion((v) => v + 1);
          return updated;
        });
      } catch {
        // Silent degradation if cancelled or network drops during async PSI lookup
      } finally {
        if (psiAbortRef.current === psiController) {
          setIsPsiLoading(false);
        }
      }
    },
    []
  );

  const executeAudit = useCallback(
    async (payload: AuditRequest) => {
      abortRef.current?.abort();
      psiAbortRef.current?.abort();
      setIsPsiLoading(false);

      const controller = new AbortController();
      abortRef.current = controller;

      setValidationError(null);
      setRequestError(null);
      setCompareBaseline(null);
      setLastPayload(payload);
      setIsLoading(true);
      setAnnouncement('Starting page compliance audit.');

      const wantsAsyncPsi =
        payload.mode === 'url' && payload.options?.includePageSpeed !== false;

      // Defer PSI from /api/audit so HTML/pixel results arrive immediately
      const immediatePayload: AuditRequest =
        payload.mode === 'url'
          ? {
              ...payload,
              options: { ...payload.options, includePageSpeed: false },
            }
          : payload;

      try {
        const response = await fetch('/api/audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(immediatePayload),
          signal: controller.signal,
        });

        if (abortRef.current !== controller) {
          return;
        }

        const body = (await response.json()) as AuditApiResponse;
        if (abortRef.current !== controller) {
          return;
        }

        if (!response.ok || !body.ok) {
          const message = !body.ok
            ? body.error.message
            : 'Audit request failed.';
          setRequestError(message);
          setAnnouncement(`Audit failed: ${message}`);
          return;
        }

        setActiveResult(body.data);
        setSelectedCategory('all');
        saveAuditToHistory(body.data);
        setHistoryVersion((v) => v + 1);
        setAnnouncement(
          `Audit complete: score ${body.data.overallScore} out of 100, grade ${body.data.grade}, ${body.data.pixels.length} tracking signals detected.`
        );

        if (wantsAsyncPsi && body.data.mode === 'url') {
          const psiTarget = body.data.metadata.finalUrl ?? body.data.metadata.target;
          void fetchAsyncPageSpeed(body.data.id, psiTarget);
        }
      } catch (err) {
        if (abortRef.current !== controller) {
          return;
        }
        if (err instanceof Error && err.name === 'AbortError') {
          setAnnouncement('Audit cancelled.');
          return;
        }
        const message =
          'Network error while running the audit. Check your connection and try again.';
        setRequestError(message);
        setAnnouncement(message);
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [fetchAsyncPageSpeed]
  );

  const handleRunUrlAudit = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setValidationError('Enter a full http:// or https:// URL to scan.');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setValidationError('URL must start with http:// or https://.');
        return;
      }
    } catch {
      setValidationError(
        'Enter a valid URL including protocol (for example https://example.com).'
      );
      return;
    }

    void executeAudit({
      mode: 'url',
      url: trimmed,
      options: { includePageSpeed },
    });
  };

  const handleRunHtmlAudit = () => {
    if (!htmlInput.trim()) {
      setValidationError(
        'Paste HTML or Shopify Liquid markup before running an audit.'
      );
      return;
    }

    void executeAudit({
      mode: 'html',
      html: htmlInput,
      sourceLabel: sourceLabel.trim() || 'HTML Snippet',
    });
  };

  const handleSelectPreset = (preset: AuditPreset) => {
    setMode('html');
    setHtmlInput(preset.html);
    setSourceLabel(preset.sourceLabel);
    void executeAudit({
      mode: 'html',
      html: preset.html,
      sourceLabel: preset.sourceLabel,
      options: { presetId: preset.id },
    });
  };

  const handleCancelLoading = () => {
    abortRef.current?.abort();
    psiAbortRef.current?.abort();
    setIsLoading(false);
    setIsPsiLoading(false);
  };

  const handleSwitchToHtmlMode = () => {
    setMode('html');
    setRequestError(null);
    window.setTimeout(() => {
      htmlTextareaRef.current?.focus();
    }, 30);
  };

  const handleRescan = () => {
    if (lastPayload) {
      void executeAudit(lastPayload);
      return;
    }
    if (activeResult?.mode === 'url') {
      void executeAudit({
        mode: 'url',
        url: activeResult.metadata.target,
        options: { includePageSpeed },
      });
    } else if (activeResult?.mode === 'html' && htmlInput.trim()) {
      void executeAudit({
        mode: 'html',
        html: htmlInput,
        sourceLabel: activeResult.metadata.target,
      });
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Sticky Utility Header */}
      <header
        data-print-hide="true"
        className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs"
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="flex items-center gap-2.5">
              <span className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)]">
                adguard-auditor
              </span>
              <span className="hidden rounded-md bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] sm:inline-flex">
                Shopify &amp; Ad Compliance
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              ref={recentBtnRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
            >
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Recent</span>
              <span className="font-mono-code rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[11px] tabular-nums">
                {history.length}
              </span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>

        <ScanInputPanel
          mode={mode}
          onModeChange={(nextMode) => {
            setMode(nextMode);
            setValidationError(null);
          }}
          urlInput={urlInput}
          onUrlInputChange={(val) => {
            setUrlInput(val);
            if (validationError) setValidationError(null);
          }}
          htmlInput={htmlInput}
          onHtmlInputChange={(val) => {
            setHtmlInput(val);
            if (validationError) setValidationError(null);
          }}
          sourceLabel={sourceLabel}
          onSourceLabelChange={setSourceLabel}
          includePageSpeed={includePageSpeed}
          onIncludePageSpeedChange={setIncludePageSpeed}
          isPageSpeedConfigured={psiConfigured}
          isLoading={isLoading}
          validationError={validationError}
          presets={AUDIT_PRESETS}
          onRunUrlAudit={handleRunUrlAudit}
          onRunHtmlAudit={handleRunHtmlAudit}
          onSelectPreset={handleSelectPreset}
          htmlTextareaRef={htmlTextareaRef}
        />

        {/* State 3: Loading */}
        {isLoading && <AuditLoadingSkeleton onCancel={handleCancelLoading} />}

        {/* State 4: Error */}
        {!isLoading && requestError && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-fail-fg)]/30 bg-[var(--status-fail-bg)] p-5 text-[var(--status-fail-fg)]"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="space-y-3">
                <div>
                  <h2 className="font-display text-sm font-bold">
                    Unable to Complete Audit
                  </h2>
                  <p className="mt-1 text-sm">{requestError}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {lastPayload && (
                    <button
                      type="button"
                      onClick={() => void executeAudit(lastPayload)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--status-fail-fg)] px-3 py-1.5 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry Audit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSwitchToHtmlMode}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--status-fail-fg)]/40 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Switch to HTML Snippet
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* State 1: Ideal / Results */}
        {!isLoading && !requestError && activeResult && (
          <div className="space-y-6">
            <ScoreDashboard
              key={`score-${activeResult.id}`}
              result={activeResult}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              isLoading={isLoading}
              isPsiLoading={isPsiLoading}
              historyCount={history.length}
              onOpenComparePicker={() => setDrawerOpen(true)}
              onRescan={handleRescan}
              onAnnounce={setAnnouncement}
            />

            {compareBaseline && (
              <CompareDiffView
                current={activeResult}
                baseline={compareBaseline}
                onClose={() => setCompareBaseline(null)}
              />
            )}

            {activeResult.metadata.seoPreview && (
              <SocialSerpPreview
                preview={activeResult.metadata.seoPreview}
                structuredDataTypes={activeResult.metadata.structuredDataTypes}
              />
            )}

            <PixelInventoryTable pixels={activeResult.pixels} />

            <PillarFindingsList
              key={`findings-${activeResult.id}`}
              result={activeResult}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onAnnounce={setAnnouncement}
            />
          </div>
        )}

        {/* State 2: Empty State */}
        {!isLoading && !requestError && !activeResult && (
          <section
            aria-label="Audit readiness overview"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center"
          >
            <div className="mx-auto max-w-xl space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--accent-link)]">
                <ShieldCheck className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Inspect tracking pixels, Consent Mode v2, and landing page health
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Enter any live landing page URL or paste Shopify Liquid/HTML above, or test instantly with a built-in compliance preset.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {AUDIT_PRESETS[0] && (
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(AUDIT_PRESETS[0]!)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Run Healthy Shopify Demo
                  </button>
                )}
                {AUDIT_PRESETS[1] && (
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(AUDIT_PRESETS[1]!)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    Inspect Broken Ad Page
                  </button>
                )}
              </div>

              {history.length > 0 && (
                <div className="mt-6 border-t border-[var(--border-subtle)] pt-5 text-left">
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Resume Recent Scan
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {history.slice(0, 3).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveResult(item);
                          setCompareBaseline(null);
                          setSelectedCategory('all');
                        }}
                        className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3 text-left transition-colors hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                      >
                        <span className="font-mono-code text-xs font-bold text-[var(--text-primary)]">
                          {item.overallScore}/100 · Grade {item.grade}
                        </span>
                        <span className="font-mono-code truncate text-xs text-[var(--text-secondary)]">
                          {item.metadata.target}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      <HistoryDrawer
        isOpen={drawerOpen}
        history={history}
        activeResultId={activeResult?.id}
        onClose={handleCloseDrawer}
        onSelectEntry={(entry) => {
          setRequestError(null);
          setCompareBaseline(null);
          setActiveResult(entry);
          setSelectedCategory('all');
          setAnnouncement(`Loaded saved audit for ${entry.metadata.target}.`);
        }}
        onCompareEntry={(entry) => {
          setCompareBaseline(entry);
          setAnnouncement(`Comparing current audit against ${entry.metadata.target}.`);
        }}
        onDeleteEntry={(id) => {
          removeAuditFromHistory(id);
          setHistoryVersion((v) => v + 1);
          if (compareBaseline?.id === id) {
            setCompareBaseline(null);
          }
        }}
        onClearAll={() => {
          clearAuditHistory();
          setCompareBaseline(null);
          setHistoryVersion((v) => v + 1);
        }}
        returnFocusRef={recentBtnRef}
      />
    </div>
  );
}
