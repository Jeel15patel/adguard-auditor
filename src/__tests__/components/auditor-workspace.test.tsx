import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditorWorkspace } from '@/components/AuditorWorkspace';
import { runAudit } from '@/lib/auditor';
import { AUDIT_PRESETS } from '@/lib/presets';

function getRequestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe('AuditorWorkspace UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders empty state initially and executes a demo preset audit with filterable findings', async () => {
    const preset = AUDIT_PRESETS[0]!;
    const mockResult = runAudit({
      mode: 'html',
      html: preset.html,
      target: preset.sourceLabel,
      presetId: preset.id,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (getRequestUrl(input) === '/api/pagespeed') {
        return new Response(JSON.stringify({ configured: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, data: mockResult }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<AuditorWorkspace />);

    await waitFor(() => {
      expect(screen.getByText(/Live CWV Ready/i)).toBeDefined();
    });

    expect(
      screen.getByText(/Inspect tracking pixels, Consent Mode v2/i)
    ).toBeDefined();

    // Trigger preset from empty state CTA
    fireEvent.click(screen.getByRole('button', { name: /Run Healthy Shopify Demo/i }));

    await waitFor(() => {
      expect(screen.getByText(/Grade A · Ad-Ready/i)).toBeDefined();
    });

    expect(screen.getByText(/Shopify Detected/i)).toBeDefined();
    expect(screen.getAllByText(/G-9XK2LMN123/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Google Search & Meta Social Card Preview/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Print \/ PDF/i })).toBeDefined();

    // Filter checks with search box to verify 0-match state and Reset Filters
    const searchInput = screen.getByPlaceholderText(
      /Filter by rule, pixel, or script/i
    );
    fireEvent.change(searchInput, { target: { value: 'nonexistent-rule-xyz' } });

    expect(screen.getByText(/No checks match current filters/i)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Reset Filters/i }));
    expect(
      screen.getByText(/Primary Web Analytics Configured/i)
    ).toBeDefined();
  });

  it('surfaces inline validation, unset PSI indicator, and switches cleanly between Live URL and HTML Snippet tabs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ configured: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(<AuditorWorkspace />);

    await waitFor(() => {
      expect(screen.getByText(/Server Key Unset \(Skips Gracefully\)/i)).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Run Audit$/i }));
    expect(
      screen.getByText(/Enter a full http:\/\/ or https:\/\/ URL to scan/i)
    ).toBeDefined();

    const urlTab = screen.getByRole('tab', { name: /Live URL/i });
    fireEvent.keyDown(urlTab, { key: 'ArrowRight' });

    const htmlTab = screen.getByRole('tab', { name: /HTML \/ Shopify Liquid/i });
    expect(htmlTab.getAttribute('aria-selected')).toBe('true');
  });

  it('renders Fix Snippets on failing checks and Before-vs-After comparison diff across saved scans', async () => {
    const healthy = runAudit({
      mode: 'html',
      html: AUDIT_PRESETS[0]!.html,
      target: AUDIT_PRESETS[0]!.sourceLabel,
      presetId: AUDIT_PRESETS[0]!.id,
    });
    const risky = runAudit({
      mode: 'html',
      html: AUDIT_PRESETS[1]!.html,
      target: AUDIT_PRESETS[1]!.sourceLabel,
      presetId: AUDIT_PRESETS[1]!.id,
    });

    let auditCallCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (getRequestUrl(input) === '/api/pagespeed') {
        return new Response(JSON.stringify({ configured: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      auditCallCount += 1;
      const payload = auditCallCount === 1 ? risky : healthy;
      return new Response(JSON.stringify({ ok: true, data: payload }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<AuditorWorkspace />);

    // Run risky preset first and expand all checks to inspect Ready-to-Paste Fix snippets
    fireEvent.click(screen.getByRole('button', { name: /Inspect Broken Ad Page/i }));
    await waitFor(() => {
      expect(screen.getByText(/Grade F · High Risk/i)).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /Expand All/i }));
    expect(screen.getAllByText(/Ready-to-Paste Fix/i).length).toBeGreaterThanOrEqual(1);

    // Run healthy preset second, then compare against risky baseline
    fireEvent.click(screen.getByRole('button', { name: /Shopify Store \(Healthy\)/i }));
    await waitFor(() => {
      expect(screen.getByText(/Grade A · Ad-Ready/i)).toBeDefined();
    });
    expect(auditCallCount).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: /^Compare$/i }));
    fireEvent.click(
      screen.getByRole('button', {
        name: new RegExp(`Compare current audit with ${risky.metadata.target}`, 'i'),
      })
    );

    expect(screen.getByText(/Before vs\. After Audit Comparison/i)).toBeDefined();
    expect(screen.getByText(/Resolved Checks/i)).toBeDefined();
  });
});
