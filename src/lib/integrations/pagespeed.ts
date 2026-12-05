import type { PageSpeedInsightsResult } from '@/lib/types/audit';

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const PSI_TIMEOUT_MS = 6_000;

interface PsiAuditMetric {
  numericValue?: number;
}

interface PsiResponsePayload {
  lighthouseResult?: {
    categories?: {
      performance?: {
        score?: number | null;
      };
    };
    audits?: Record<string, PsiAuditMetric | undefined>;
  };
}

export interface PageSpeedFetcherDeps {
  fetchImpl?: typeof fetch;
  apiKey?: string;
}

/**
 * Queries Google PageSpeed Insights v5 for live Core Web Vitals when an API key
 * is configured. Gracefully skips or returns an error status without failing
 * the primary HTML/pixel compliance audit.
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
    category: 'performance',
    key: apiKey,
  });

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
    const rawScore = payload.lighthouseResult?.categories?.performance?.score;
    const audits = payload.lighthouseResult?.audits ?? {};

    const lcpMs = audits['largest-contentful-paint']?.numericValue;
    const cls = audits['cumulative-layout-shift']?.numericValue;
    const inpMs =
      audits['interaction-to-next-paint']?.numericValue ??
      audits['max-potential-fid']?.numericValue;
    const fcpMs = audits['first-contentful-paint']?.numericValue;

    return {
      status: 'ok',
      performanceScore:
        typeof rawScore === 'number' ? Math.round(rawScore * 100) : undefined,
      lcpMs: typeof lcpMs === 'number' ? Math.round(lcpMs) : undefined,
      cls: typeof cls === 'number' ? Number(cls.toFixed(3)) : undefined,
      inpMs: typeof inpMs === 'number' ? Math.round(inpMs) : undefined,
      fcpMs: typeof fcpMs === 'number' ? Math.round(fcpMs) : undefined,
    };
  } catch {
    return {
      status: 'error',
      reason: 'PageSpeed Insights request timed out or could not be reached.',
    };
  }
}
