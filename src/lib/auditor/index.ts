import crypto from 'node:crypto';
import * as cheerio from 'cheerio';

import { extractPixels } from '@/lib/auditor/extractors/pixels';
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
} from '@/lib/types/audit';

export const AUDIT_ENGINE_VERSION = '1.0.0';

export interface RunAuditInput {
  mode: AuditMode;
  html: string;
  target: string;
  finalUrl?: string;
  redirectCount?: number;
  htmlBytes?: number;
  pageSpeed?: PageSpeedInsightsResult;
  presetId?: string;
  durationMsOverride?: number;
}

/**
 * Executes a deterministic HTML, tracking-pixel, compliance, SEO, and
 * accessibility/performance audit against the supplied HTML document.
 */
export function runAudit(input: RunAuditInput): AuditResult {
  const startedAt = Date.now();
  const $ = cheerio.load(input.html);

  const pixelExtraction = extractPixels($);
  const hasTrackingPixels = pixelExtraction.pixels.some(
    (p) => p.vendor !== 'shopify'
  );

  const trackingChecks = evaluateTrackingPillar(pixelExtraction);
  const complianceChecks = evaluateCompliancePillar($, hasTrackingPixels);
  const seoChecks = evaluateSeoPillar($);
  const performanceChecks = evaluatePerformancePillar($);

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
        : 'PageSpeed Insights was not requested or API key is not configured.',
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
      redirectCount: input.redirectCount,
      htmlBytes: input.htmlBytes ?? Buffer.byteLength(input.html, 'utf8'),
      isShopifyDetected: pixelExtraction.isShopifyDetected,
      presetId: input.presetId,
    },
  };
}
