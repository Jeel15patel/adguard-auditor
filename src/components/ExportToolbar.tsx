'use client';

import { Check, Copy, FileCode2, FileJson, Printer, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { serializeAuditToJson } from '@/lib/export/json';
import { formatAuditToMarkdown } from '@/lib/export/markdown';
import type { AuditResult } from '@/lib/types/audit';

interface ExportToolbarProps {
  result: AuditResult;
  isLoading: boolean;
  onRescan: () => void;
  onAnnounce: (message: string) => void;
}

function buildFilenameBase(target: string): string {
  const cleaned = target
    .replace(/^https?:\/\//i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `adguard-audit-${cleaned || 'report'}`;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportToolbar({
  result,
  isLoading,
  onRescan,
  onAnnounce,
}: ExportToolbarProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleExportMarkdown = () => {
    const md = formatAuditToMarkdown(result);
    const filename = `${buildFilenameBase(result.metadata.target)}.md`;
    triggerDownload(filename, md, 'text/markdown;charset=utf-8');
    onAnnounce(`Exported Markdown report ${filename}.`);
  };

  const handleExportJson = () => {
    const json = serializeAuditToJson(result);
    const filename = `${buildFilenameBase(result.metadata.target)}.json`;
    triggerDownload(filename, json, 'application/json;charset=utf-8');
    onAnnounce(`Exported JSON report ${filename}.`);
  };

  const handleCopyMarkdown = async () => {
    const md = formatAuditToMarkdown(result);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      onAnnounce('Markdown audit report copied to clipboard.');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onAnnounce('Clipboard unavailable; use Export .md instead.');
    }
  };

  return (
    <div data-print-hide="true" className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleExportMarkdown}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
      >
        <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
        Export .md
      </button>

      <button
        type="button"
        onClick={handleExportJson}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
      >
        <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
        Export .json
      </button>

      <button
        type="button"
        onClick={handleCopyMarkdown}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[var(--status-pass-fg)]" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {copied ? 'Copied' : 'Copy .md'}
      </button>

      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
      >
        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
        Print / PDF
      </button>

      <button
        type="button"
        onClick={onRescan}
        disabled={isLoading}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-link)]"
      >
        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
        Re-scan
      </button>
    </div>
  );
}
