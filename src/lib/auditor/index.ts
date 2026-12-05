import crypto from 'node:crypto';
import * as cheerio from 'cheerio';

import { extractAssetSignals } from '@/lib/auditor/extractors/assets';
import { extractConsentSignals } from '@/lib/auditor/extractors/consent';
import { extractPixels } from '@/lib/auditor/extractors/pixels';
import { extractStructuredData } from '@/lib/auditor/extractors/structured-data';
import { evaluateCompliancePillar } from '@/lib/auditor/pillars/compliance';
import { evaluatePerformancePillar } from '@/lib/auditor/pillars/performance';
import { evaluateSeoPillar } from '@/lib/auditor/pillars/seo';
import { evaluateTrackingPillar } from '@/lib/auditor/pillars/tracking';
import {
  buildCategoryScore,
  computeOverallScore,
  resolveGradeAndVerdict,
} from '@/lib/auditor/scoring';
import type {
  AuditCategoryId,
  AuditMode,
  AuditResult,
  CategoryScore,
  PageSpeedInsightsResult,
  RobotsTxtSummary,
  SecurityHeadersSummary,
} from '@/lib/types/audit';

export const AUDIT_ENGINE_VERSION = '2.0.0';

export interface RunAuditInput {
  mode: AuditMode;
  html: string;
  target: string;
  finalUrl?: string;
  httpStatus?: number;
  redirectCount?: number;
  redirectChain?: string[];
  headers?: Record<string, string>;
  robotsTxt?: RobotsTxtSummary;
  sitemapDetected?: boolean;
  htmlBytes?: number;
  pageSpeed?: PageSpeedInsightsResult;
  presetId?: string;
  durationMsOverride?: number;
}

function buildSecurityHeadersSummary(
  headers?: Record<string, string>
): SecurityHeadersSummary | undefined {
  if (!headers) return undefined;
  return {
    hsts: Boolean(headers['strict-transport-security']),
    referrerPolicy: headers['referrer-policy'],
    xRobotsTag: headers['x-robots-tag'],
    contentSecurityPolicy: Boolean(headers['content-security-policy']),
  };
}

/**
 * Executes a deterministic HTML, tracking-pixel, Shopify, Consent Mode v2,
 * compliance, SEO, and accessibility/performance audit.
 */
export function runAudit(input: RunAuditInput): AuditResult {
  const startedAt = Date.now();
  const $ = cheerio.load(input.html);
  const effectiveUrl = input.finalUrl ?? input.target;

  const pixelExtraction = extractPixels($, input.html);
  const consentExtraction = extractConsentSignals($);
  const structuredExtraction = extractStructuredData($, effectiveUrl);
  const assetExtraction = extractAssetSignals(
    $,
    input.mode === 'url' ? effectiveUrl : undefined
  );
  const securityHeaders = buildSecurityHeadersSummary(input.headers);
  const hasTrackingPixels = pixelExtraction.pixels.some(
    (p) => p.vendor !== 'shopify'
  );

  const trackingChecks = evaluateTrackingPillar(pixelExtraction);
  const complianceChecks = evaluateCompliancePillar($, {
    hasTrackingPixels,
    consent: consentExtraction,
    isPasswordProtected: pixelExtraction.shopify.isPasswordProtected,
  });
  const seoChecks = evaluateSeoPillar($, {
    structured: structuredExtraction,
    isShopifyDetected: pixelExtraction.isShopifyDetected,
    securityHeaders,
    robotsTxt: input.robotsTxt,
  });
  const performanceChecks = evaluatePerformancePillar($, {
    assets: assetExtraction,
    securityHeaders,
    redirectCount: input.redirectCount,
    targetUrl: input.mode === 'url' ? effectiveUrl : undefined,
  });

  const categories: Record<AuditCategoryId, CategoryScore> = {
    tracking: buildCategoryScore('tracking', trackingChecks),
    compliance: buildCategoryScore('compliance', complianceChecks),
    seo: buildCategoryScore('seo', seoChecks),
    performance: buildCategoryScore('performance', performanceChecks),
  };

  const overallScore = computeOverallScore(categories);
  const { grade, verdict } = resolveGradeAndVerdict(overallScore);

  const pageSpeed: PageSpeedInsightsResult = input.pageSpeed ?? {
    status: 'skipped',
    reason:
      input.mode === 'html'
        ? 'PageSpeed Insights requires a live public URL.'
        : 'PageSpeed Insights was deferred or API key is not configured.',
  };

  return {
    id: crypto.randomUUID(),
    schemaVersion: '1.0',
    mode: input.mode,
    overallScore,
    grade,
    verdict,
    categories,
    pixels: pixelExtraction.pixels,
    pageSpeed,
    metadata: {
      auditedAt: new Date().toISOString(),
      durationMs:
        input.durationMsOverride ?? Math.max(1, Date.now() - startedAt),
      engineVersion: AUDIT_ENGINE_VERSION,
      target: input.target,
      finalUrl: input.finalUrl,
      httpStatus: input.httpStatus,
      redirectCount: input.redirectCount,
      redirectChain: input.redirectChain,
      htmlBytes: input.htmlBytes ?? Buffer.byteLength(input.html, 'utf8'),
      isShopifyDetected: pixelExtraction.isShopifyDetected,
      isPasswordProtected: pixelExtraction.shopify.isPasswordProtected,
      isLikelySpaShell: assetExtraction.isLikelySpaShell,
      liquidTemplatesDetected: pixelExtraction.shopify.liquidTemplatesDetected,
      structuredDataTypes: structuredExtraction.structuredDataTypes,
      securityHeaders,
      robotsTxt: input.robotsTxt,
      sitemapDetected: input.sitemapDetected,
      seoPreview: structuredExtraction.seoPreview,
      presetId: input.presetId,
    },
  };
}
