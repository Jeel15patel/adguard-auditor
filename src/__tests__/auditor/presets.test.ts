import { describe, expect, it } from 'vitest';

import { runAudit } from '@/lib/auditor';
import { AUDIT_PRESETS, getPresetById } from '@/lib/presets';

describe('demo presets', () => {
  it('produces deterministic results and matches expected readiness bands for all 3 presets', () => {
    expect(AUDIT_PRESETS).toHaveLength(3);

    const shopify = getPresetById('compliant-shopify-dtc')!;
    const risky = getPresetById('risky-ad-landing')!;
    const partial = getPresetById('partial-tracking-saas')!;

    const r1 = runAudit({
      mode: 'html',
      html: shopify.html,
      target: shopify.sourceLabel,
      presetId: shopify.id,
      durationMsOverride: 5,
    });
    const r2 = runAudit({
      mode: 'html',
      html: shopify.html,
      target: shopify.sourceLabel,
      presetId: shopify.id,
      durationMsOverride: 5,
    });

    // Determinism check ignoring non-deterministic id/timestamp
    expect(r1.overallScore).toBe(r2.overallScore);
    expect(r1.categories).toEqual(r2.categories);
    expect(r1.pixels).toEqual(r2.pixels);

    expect(r1.overallScore).toBeGreaterThanOrEqual(90);
    expect(r1.grade).toBe('A');
    expect(r1.verdict).toBe('ad-ready');
    expect(r1.metadata.isShopifyDetected).toBe(true);

    const riskyResult = runAudit({
      mode: 'html',
      html: risky.html,
      target: risky.sourceLabel,
      presetId: risky.id,
    });
    expect(riskyResult.overallScore).toBeLessThan(50);
    expect(riskyResult.grade).toBe('F');
    expect(riskyResult.verdict).toBe('high-risk');

    const partialResult = runAudit({
      mode: 'html',
      html: partial.html,
      target: partial.sourceLabel,
      presetId: partial.id,
    });
    expect(partialResult.overallScore).toBeGreaterThanOrEqual(50);
    expect(partialResult.overallScore).toBeLessThan(80);
    expect(partialResult.verdict).toBe('needs-attention');
  });
});
