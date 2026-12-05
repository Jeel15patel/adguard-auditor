'use client';

import { Code2, Globe, Sparkles, X } from 'lucide-react';
import { useRef, type KeyboardEvent, type RefObject } from 'react';

import type { AuditMode, AuditPreset } from '@/lib/types/audit';

interface ScanInputPanelProps {
  mode: AuditMode;
  onModeChange: (mode: AuditMode) => void;
  urlInput: string;
  onUrlInputChange: (value: string) => void;
  htmlInput: string;
  onHtmlInputChange: (value: string) => void;
  sourceLabel: string;
  onSourceLabelChange: (value: string) => void;
  includePageSpeed: boolean;
  onIncludePageSpeedChange: (checked: boolean) => void;
  isPageSpeedConfigured?: boolean | null;
  isLoading: boolean;
  validationError: string | null;
  presets: readonly AuditPreset[];
  onRunUrlAudit: () => void;
  onRunHtmlAudit: () => void;
  onSelectPreset: (preset: AuditPreset) => void;
  htmlTextareaRef: RefObject<HTMLTextAreaElement | null>;
}

export function ScanInputPanel({
  mode,
  onModeChange,
  urlInput,
  onUrlInputChange,
  htmlInput,
  onHtmlInputChange,
  sourceLabel,
  onSourceLabelChange,
  includePageSpeed,
  onIncludePageSpeedChange,
  isPageSpeedConfigured = null,
  isLoading,
  validationError,
  presets,
  onRunUrlAudit,
  onRunHtmlAudit,
  onSelectPreset,
  htmlTextareaRef,
}: ScanInputPanelProps) {
  const urlTabRef = useRef<HTMLButtonElement | null>(null);
  const htmlTabRef = useRef<HTMLButtonElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowLeft' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      event.preventDefault();
      const nextMode: AuditMode =
        event.key === 'Home'
          ? 'url'
          : event.key === 'End'
            ? 'html'
            : mode === 'url'
              ? 'html'
              : 'url';
      onModeChange(nextMode);
      const nextTab = nextMode === 'url' ? urlTabRef.current : htmlTabRef.current;
      nextTab?.focus();
    }
  };

  return (
    <section
      data-print-hide="true"
      aria-labelledby="audit-input-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
    >
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            id="audit-input-heading"
            className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]"
          >
            Landing Page &amp; Pixel Compliance Auditor
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Audit live URLs or raw Shopify Liquid / HTML markup for GA4, Meta Pixel,
            Consent Mode v2, ad policy readiness, SEO, and accessibility.
          </p>
        </div>
      </div>

      {/* ARIA Tabs */}
      <div
        role="tablist"
        aria-label="Audit input mode"
        className="mb-4 inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1"
      >
        <button
          ref={urlTabRef}
          id="tab-url"
          role="tab"
          type="button"
          aria-selected={mode === 'url'}
          aria-controls="panel-url"
          tabIndex={mode === 'url' ? 0 : -1}
          onClick={() => onModeChange('url')}
          onKeyDown={handleTabKeyDown}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)] ${
            mode === 'url'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Globe className="h-4 w-4" aria-hidden="true" />
          Live URL
        </button>

        <button
          ref={htmlTabRef}
          id="tab-html"
          role="tab"
          type="button"
          aria-selected={mode === 'html'}
          aria-controls="panel-html"
          tabIndex={mode === 'html' ? 0 : -1}
          onClick={() => onModeChange('html')}
          onKeyDown={handleTabKeyDown}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)] ${
            mode === 'html'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Code2 className="h-4 w-4" aria-hidden="true" />
          HTML / Shopify Liquid
        </button>
      </div>

      {/* URL Tab Panel */}
      <div
        id="panel-url"
        role="tabpanel"
        aria-labelledby="tab-url"
        hidden={mode !== 'url'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunUrlAudit();
          }}
          noValidate
          className="space-y-3"
        >
          <div>
            <label
              htmlFor="audit-url-input"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]"
            >
              Landing Page or Shopify Store URL
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1 min-w-0">
                <input
                  ref={urlInputRef}
                  id="audit-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => onUrlInputChange(e.target.value)}
                  placeholder="https://store.example.com/products/serum"
                  aria-invalid={Boolean(validationError && mode === 'url')}
                  aria-describedby={
                    validationError && mode === 'url' ? 'input-error-text' : undefined
                  }
                  className="font-mono-code min-h-[44px] w-full rounded-md border border-[var(--border-input)] bg-[var(--bg-surface)] px-3 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                />
                {urlInput.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onUrlInputChange('');
                      urlInputRef.current?.focus();
                    }}
                    aria-label="Clear URL input"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
              >
                {isLoading ? 'Auditing...' : 'Run Audit'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              id="psi-toggle"
              type="checkbox"
              checked={includePageSpeed}
              onChange={(e) => onIncludePageSpeedChange(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--border-input)] accent-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
            />
            <label
              htmlFor="psi-toggle"
              className="text-xs text-[var(--text-secondary)]"
            >
              Include live Google PageSpeed Insights (Mobile Core Web Vitals)
            </label>
            {isPageSpeedConfigured === true && (
              <span className="inline-flex items-center rounded-full bg-[var(--status-pass-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-pass-fg)]">
                Live CWV Ready
              </span>
            )}
            {isPageSpeedConfigured === false && (
              <span className="inline-flex items-center rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-warn-fg)]">
                Server Key Unset (Skips Gracefully)
              </span>
            )}
          </div>
        </form>
      </div>

      {/* HTML / Snippet Tab Panel */}
      <div
        id="panel-html"
        role="tabpanel"
        aria-labelledby="tab-html"
        hidden={mode !== 'html'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunHtmlAudit();
          }}
          noValidate
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="audit-label-input"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]"
              >
                Snippet Label (Optional)
              </label>
              <input
                id="audit-label-input"
                type="text"
                value={sourceLabel}
                onChange={(e) => onSourceLabelChange(e.target.value)}
                placeholder="e.g., theme.liquid head / product-landing.html"
                className="min-h-[40px] w-full rounded-md border border-[var(--border-input)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
              />
            </div>
            <div className="flex items-end justify-start sm:justify-end">
              <span className="font-mono-code text-xs text-[var(--text-secondary)]">
                {htmlInput.length.toLocaleString()} chars
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="audit-html-textarea"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]"
            >
              HTML / Shopify Theme Markup
            </label>
            <textarea
              ref={htmlTextareaRef}
              id="audit-html-textarea"
              rows={6}
              value={htmlInput}
              onChange={(e) => onHtmlInputChange(e.target.value)}
              placeholder="Paste full page View Source HTML or Shopify <head> + footer markup..."
              aria-invalid={Boolean(validationError && mode === 'html')}
              aria-describedby={
                validationError && mode === 'html' ? 'input-error-text' : undefined
              }
              className="font-mono-code w-full rounded-lg border border-[var(--border-input)] bg-[var(--bg-code)] p-3 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
            >
              {isLoading ? 'Auditing...' : 'Audit Snippet'}
            </button>
          </div>
        </form>
      </div>

      {validationError && (
        <p
          id="input-error-text"
          role="alert"
          className="mt-3 rounded-md border border-[var(--status-fail-fg)]/25 bg-[var(--status-fail-bg)] px-3 py-2 text-xs font-medium text-[var(--status-fail-fg)]"
        >
          {validationError}
        </p>
      )}

      {/* 1-Click Demo Presets */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Try preset:
        </span>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={isLoading}
            onClick={() => onSelectPreset(preset)}
            className="inline-flex min-h-[34px] items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-input)] hover:bg-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
          >
            {preset.shortLabel}
          </button>
        ))}
      </div>
    </section>
  );
}
