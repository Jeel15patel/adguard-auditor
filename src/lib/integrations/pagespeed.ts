import type {
  PageSpeedInsightsResult,
  PageSpeedOpportunity,
} from '@/lib/types/audit';

const PSI_ENDPOINT =
  'https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed';
const PSI_TIMEOUT_MS = 18_000;

interface PsiAuditEntry {
  id?: string;
  title?: string;
  numericValue?: number;
  details?: {
    type?: string;
    overallSavingsMs?: number;
  };
}

interface PsiResponsePayload {
  loadingExperience?: {
    overall_category?: string;
  };
  lighthouseResult?: {
    categories?: {
      performance?: { score?: number | null };
      accessibility?: { score?: number | null };
      seo?: { score?: number | null };
    };
    audits?: Record<string, PsiAuditEntry | undefined>;
  };
}

export interface PageSpeedFetcherDeps {
  fetchImpl?: typeof fetch;
  apiKey?: string;
}

function toScore(raw: number | null | undefined): number | undefined {
  return typeof raw === 'number' ? Math.round(raw * 100) : undefined;
}

function toCrux(
  raw: string | undefined
): PageSpeedInsightsResult['cruxOverall'] {
  if (raw === 'FAST' || raw === 'AVERAGE' || raw === 'SLOW') {
    return raw;
  }
  return undefined;
}

/**
 * Returns whether a non-empty server `PAGESPEED_API_KEY` is configured.
 */
export function isPageSpeedConfigured(): boolean {
  return Boolean(process.env.PAGESPEED_API_KEY?.trim());
}

/**
 * Queries Google PageSpeed Insights v5 for live Core Web Vitals, CrUX field
 * status, Accessibility/SEO scores, and top optimization opportunities.
 */
export async function fetchPageSpeedInsights(
  targetUrl: string,
  deps: PageSpeedFetcherDeps = {}
): Promise<PageSpeedInsightsResult> {
  const apiKey = (deps.apiKey ?? process.env.PAGESPEED_API_KEY ?? '').trim();
  if (!apiKey) {
    return {
      status: 'skipped',
      reason: 'PAGESPEED_API_KEY is not configured; static HTML checks completed.',
    };
  }

  const fetchFn = deps.fetchImpl ?? fetch;
  const query = new URLSearchParams({
    url: targetUrl,
    strategy: 'mobile',
    key: apiKey,
  });
  query.append('category', 'performance');
  query.append('category', 'accessibility');
  query.append('category', 'seo');

  try {
    const response = await fetchFn(`${PSI_ENDPOINT}?${query.toString()}`, {
      method: 'GET',
      signal: AbortSignal.timeout(PSI_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        status: 'error',
        reason: `PageSpeed Insights returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as PsiResponsePayload;
    const categories = payload.lighthouseResult?.categories;
    const audits = payload.lighthouseResult?.audits ?? {};

    const lcpMs = audits['largest-contentful-paint']?.numericValue;
    const cls = audits['cumulative-layout-shift']?.numericValue;
    const inpMs =
      audits['interaction-to-next-paint']?.numericValue ??
      audits['max-potential-fid']?.numericValue;
    const fcpMs = audits['first-contentful-paint']?.numericValue;
    const ttfbMs = audits['server-response-time']?.numericValue;
    const tbtMs = audits['total-blocking-time']?.numericValue;
    const speedIndexMs = audits['speed-index']?.numericValue;
    const totalByteWeight = audits['total-byte-weight']?.numericValue;

    const opportunities: PageSpeedOpportunity[] = Object.entries(audits)
      .filter(([, entry]) => {
        const savings = entry?.details?.overallSavingsMs;
        return (
          entry?.details?.type === 'opportunity' &&
          typeof savings === 'number' &&
          savings >= 100 &&
          Boolean(entry.title)
        );
      })
      .sort(
        (a, b) =>
          (b[1]?.details?.overallSavingsMs ?? 0) -
          (a[1]?.details?.overallSavingsMs ?? 0)
      )
      .slice(0, 3)
      .map(([id, entry]) => ({
        id,
        title: entry?.title ?? id,
        savingsMs: Math.round(entry?.details?.overallSavingsMs ?? 0),
      }));

    return {
      status: 'ok',
      performanceScore: toScore(categories?.performance?.score),
      accessibilityScore: toScore(categories?.accessibility?.score),
      seoScore: toScore(categories?.seo?.score),
      lcpMs: typeof lcpMs === 'number' ? Math.round(lcpMs) : undefined,
      cls: typeof cls === 'number' ? Number(cls.toFixed(3)) : undefined,
      inpMs: typeof inpMs === 'number' ? Math.round(inpMs) : undefined,
      fcpMs: typeof fcpMs === 'number' ? Math.round(fcpMs) : undefined,
      ttfbMs: typeof ttfbMs === 'number' ? Math.round(ttfbMs) : undefined,
      tbtMs: typeof tbtMs === 'number' ? Math.round(tbtMs) : undefined,
      speedIndexMs:
        typeof speedIndexMs === 'number' ? Math.round(speedIndexMs) : undefined,
      totalByteWeight:
        typeof totalByteWeight === 'number'
          ? Math.round(totalByteWeight)
          : undefined,
      cruxOverall: toCrux(payload.loadingExperience?.overall_category),
      ...(opportunities.length > 0 ? { opportunities } : {}),
    };
  } catch {
    return {
      status: 'error',
      reason: 'PageSpeed Insights request timed out or could not be reached.',
    };
  }
}
