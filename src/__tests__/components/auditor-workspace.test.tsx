import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditorWorkspace } from '@/components/AuditorWorkspace';
import { runAudit } from '@/lib/auditor';
import { AUDIT_PRESETS } from '@/lib/presets';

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

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: mockResult }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(<AuditorWorkspace />);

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

  it('surfaces inline validation and switches cleanly between Live URL and HTML Snippet tabs', () => {
    render(<AuditorWorkspace />);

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

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: risky }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: healthy }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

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
    expect(fetchMock).toHaveBeenCalledTimes(2);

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
