import { describe, expect, it, vi } from 'vitest';

import {
  createPageSpeedPostHandler,
  createPageSpeedStatusHandler,
} from '@/app/api/pagespeed/route';
import { fetchPageSpeedInsights } from '@/lib/integrations/pagespeed';
import type { PageSpeedApiResponse } from '@/lib/types/audit';

describe('POST /api/pagespeed and fetchPageSpeedInsights', () => {
  it('rejects private/SSRF URLs on /api/pagespeed', async () => {
    const POST = createPageSpeedPostHandler();
    const res = await POST(
      new Request('http://localhost/api/pagespeed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'http://127.0.0.1:8080/admin' }),
      })
    );

    expect(res.status).toBe(403);
    const json = (await res.json()) as PageSpeedApiResponse;
    expect(json.ok).toBe(false);
    if (!json.ok) {
      expect(json.error.code).toBe('SSRF_BLOCKED');
    }
  });

  it('extracts extended Lighthouse scores, CrUX category, TTFB/TBT, and opportunities', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          loadingExperience: { overall_category: 'FAST' },
          lighthouseResult: {
            categories: {
              performance: { score: 0.91 },
              accessibility: { score: 0.96 },
              seo: { score: 1 },
            },
            audits: {
              'largest-contentful-paint': { numericValue: 1850 },
              'cumulative-layout-shift': { numericValue: 0.032 },
              'first-contentful-paint': { numericValue: 920 },
              'server-response-time': { numericValue: 210 },
              'total-blocking-time': { numericValue: 85 },
              'unused-javascript': {
                title: 'Reduce unused JavaScript',
                details: { type: 'opportunity', overallSavingsMs: 420 },
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const psi = await fetchPageSpeedInsights('https://shop.example.com/', {
      apiKey: 'test-key-not-real',
      fetchImpl: mockFetch,
    });

    expect(psi.status).toBe('ok');
    expect(psi.performanceScore).toBe(91);
    expect(psi.accessibilityScore).toBe(96);
    expect(psi.seoScore).toBe(100);
    expect(psi.ttfbMs).toBe(210);
    expect(psi.tbtMs).toBe(85);
    expect(psi.cruxOverall).toBe('FAST');
    expect(psi.opportunities?.[0]).toEqual({
      id: 'unused-javascript',
      title: 'Reduce unused JavaScript',
      savingsMs: 420,
    });
  });

  it('reports configured: true with no-store when server key is set', async () => {
    const GET = createPageSpeedStatusHandler({
      hasKey: () => true,
      waitForRequest: async () => {},
    });
    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = (await res.json()) as { configured: boolean };
    expect(json).toEqual({ configured: true });
  });

  it('reports configured: false with no-store when server key is missing', async () => {
    const GET = createPageSpeedStatusHandler({
      hasKey: () => false,
      waitForRequest: async () => {},
    });
    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = (await res.json()) as { configured: boolean };
    expect(json).toEqual({ configured: false });
  });
});
