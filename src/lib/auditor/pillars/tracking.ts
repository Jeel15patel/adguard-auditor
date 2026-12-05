import type { PixelExtractionResult } from '@/lib/auditor/extractors/pixels';
import { createAuditCheck } from '@/lib/auditor/scoring';
import type { AuditCheck } from '@/lib/types/audit';

export function evaluateTrackingPillar(
  extraction: PixelExtractionResult
): AuditCheck[] {
  const { pixels, hasGtmNoscript, hasMetaNoscript, hasShopifyWebPixel } =
    extraction;
  const nonShopifyPixels = pixels.filter((p) => p.vendor !== 'shopify');

  // 1. Primary Analytics (24 pts)
  const validGa4 = pixels.filter(
    (p) => p.vendor === 'ga4' && p.status === 'valid'
  );
  const validGtm = pixels.filter(
    (p) => p.vendor === 'gtm' && p.status === 'valid'
  );
  const legacyUa = pixels.filter((p) => p.vendor === 'ua');

  const primaryAnalyticsCheck = (() => {
    if (validGa4.length > 0 || hasShopifyWebPixel) {
      const evidence = [
        ...validGa4.map((p) => `GA4 ${p.id} (${p.evidence})`),
        ...(hasShopifyWebPixel ? ['Shopify Web Pixels / Analytics detected'] : []),
      ];
      return createAuditCheck({
        id: 'tracking.primary_analytics',
        category: 'tracking',
        title: 'Primary Web Analytics Configured',
        status: 'pass',
        maxPoints: 24,
        summary: 'Valid GA4 measurement ID or Shopify analytics runtime detected.',
        evidence,
        remediation: 'Keep GA4 measurement active and verify page_view events in GA4 DebugView.',
      });
    }

    if (validGtm.length > 0 || legacyUa.length > 0) {
      return createAuditCheck({
        id: 'tracking.primary_analytics',
        category: 'tracking',
        title: 'Primary Web Analytics Configured',
        status: 'warn',
        maxPoints: 24,
        summary:
          validGtm.length > 0
            ? 'Google Tag Manager container detected, but no direct GA4 (G-) tag is visible in page HTML.'
            : 'Only legacy Universal Analytics (UA-) detected; GA4 is missing.',
        evidence: [
          ...validGtm.map((p) => `GTM ${p.id}`),
          ...legacyUa.map((p) => `Legacy UA ${p.id}`),
        ],
        remediation:
          'Deploy a valid GA4 tag (G-XXXXXXXXXX) either directly via gtag.js or inside your GTM container.',
      });
    }

    return createAuditCheck({
      id: 'tracking.primary_analytics',
      category: 'tracking',
      title: 'Primary Web Analytics Configured',
      status: 'fail',
      maxPoints: 24,
      summary: 'No GA4, Shopify analytics, or GTM measurement tag was detected.',
      evidence: ['No GA4 (G-*), GTM (GTM-*), or Shopify Web Pixel signals found.'],
      remediation:
        'Install Google Analytics 4 (G-XXXXXXXXXX) or Shopify Google & YouTube channel tracking before driving paid traffic.',
    });
  })();

  // 2. Ad Pixel Presence (20 pts)
  const validAdPixels = pixels.filter(
    (p) =>
      (p.vendor === 'meta' ||
        p.vendor === 'google_ads' ||
        p.vendor === 'tiktok') &&
      p.status === 'valid'
  );
  const invalidAdPixels = pixels.filter(
    (p) =>
      (p.vendor === 'meta' ||
        p.vendor === 'google_ads' ||
        p.vendor === 'tiktok') &&
      p.status !== 'valid'
  );

  const adPixelCheck = (() => {
    if (validAdPixels.length > 0) {
      return createAuditCheck({
        id: 'tracking.ad_pixel_presence',
        category: 'tracking',
        title: 'Ad Platform Conversion Pixel Present',
        status: 'pass',
        maxPoints: 20,
        summary: `Detected ${validAdPixels.length} valid paid-media conversion pixel(s).`,
        evidence: validAdPixels.map(
          (p) => `${p.vendor.toUpperCase()} ${p.id} (${p.detectionMethod})`
        ),
        remediation:
          'Verify conversion events (ViewContent, AddToCart, Purchase, Lead) fire cleanly in Meta Pixel Helper / Tag Assistant.',
      });
    }

    if (validGtm.length > 0 || invalidAdPixels.length > 0) {
      return createAuditCheck({
        id: 'tracking.ad_pixel_presence',
        category: 'tracking',
        title: 'Ad Platform Conversion Pixel Present',
        status: 'warn',
        maxPoints: 20,
        summary:
          invalidAdPixels.length > 0
            ? 'Ad pixel detected, but its ID appears malformed or uses a placeholder.'
            : 'GTM container found, but no Meta, Google Ads, or TikTok pixel is visible in static HTML.',
        evidence:
          invalidAdPixels.length > 0
            ? invalidAdPixels.map((p) => `${p.vendor}: ${p.id} (${p.status})`)
            : validGtm.map((p) => `GTM container: ${p.id}`),
        remediation:
          'Replace placeholder ad pixel IDs with live production IDs or confirm pixels fire inside your GTM container.',
      });
    }

    return createAuditCheck({
      id: 'tracking.ad_pixel_presence',
      category: 'tracking',
      title: 'Ad Platform Conversion Pixel Present',
      status: 'fail',
      maxPoints: 20,
      summary: 'No Meta Pixel, Google Ads (AW-), or TikTok conversion pixel found.',
      evidence: ['Zero ad-platform pixels detected in scripts or noscript blocks.'],
      remediation:
        'Add your Meta Pixel (fbq), Google Ads conversion tag (AW-*), or TikTok Pixel before launching paid ad campaigns.',
    });
  })();

  // 3. Valid Pixel IDs (20 pts)
  const badPixels = nonShopifyPixels.filter(
    (p) => p.status === 'placeholder' || p.status === 'malformed'
  );
  const goodPixels = nonShopifyPixels.filter(
    (p) => p.status === 'valid' || p.status === 'legacy'
  );

  const validIdsCheck = (() => {
    if (nonShopifyPixels.length === 0) {
      return createAuditCheck({
        id: 'tracking.valid_pixel_ids',
        category: 'tracking',
        title: 'Valid Production Pixel IDs',
        status: 'fail',
        maxPoints: 20,
        summary: 'No tracking pixel IDs found to validate.',
        evidence: ['0 tracking identifiers extracted.'],
        remediation: 'Install production analytics and ad pixels with verified account IDs.',
      });
    }

    if (badPixels.length === 0) {
      return createAuditCheck({
        id: 'tracking.valid_pixel_ids',
        category: 'tracking',
        title: 'Valid Production Pixel IDs',
        status: 'pass',
        maxPoints: 20,
        summary: 'All extracted pixel and container IDs match valid production formats.',
        evidence: nonShopifyPixels.map((p) => `${p.vendor}: ${p.id} (valid)`),
        remediation: 'No ID format changes required.',
      });
    }

    if (goodPixels.length > 0) {
      return createAuditCheck({
        id: 'tracking.valid_pixel_ids',
        category: 'tracking',
        title: 'Valid Production Pixel IDs',
        status: 'warn',
        maxPoints: 20,
        summary: `${badPixels.length} pixel ID(s) appear to be placeholders or malformed alongside valid tags.`,
        evidence: badPixels.map((p) => `${p.vendor}: "${p.id}" -> ${p.status}`),
        remediation:
          'Remove leftover template/demo pixel IDs (e.g. G-XXXXXXXXXX or 123456789012345) from your theme.',
      });
    }

    return createAuditCheck({
      id: 'tracking.valid_pixel_ids',
      category: 'tracking',
      title: 'Valid Production Pixel IDs',
      status: 'fail',
      maxPoints: 20,
      summary: 'All detected tracking IDs are placeholders or malformed.',
      evidence: badPixels.map((p) => `${p.vendor}: "${p.id}" (${p.status})`),
      remediation:
        'Replace every placeholder or malformed ID with your live GA4, GTM, Meta, or Google Ads ID.',
    });
  })();

  // 4. Duplicate Pixel Initialization Guard (16 pts)
  const maxJsInit = nonShopifyPixels.reduce(
    (max, p) => Math.max(max, p.jsInitCount),
    0
  );
  const duplicatedPixels = nonShopifyPixels.filter((p) => p.jsInitCount > 1);

  const duplicateInitCheck = (() => {
    if (nonShopifyPixels.length === 0) {
      return createAuditCheck({
        id: 'tracking.no_duplicate_init',
        category: 'tracking',
        title: 'No Duplicate Pixel Initialization',
        status: 'fail',
        maxPoints: 16,
        summary: 'Cannot verify duplicate initialization because no tracking tags are installed.',
        evidence: ['No script initializations found.'],
        remediation: 'Install each tracking script once in the document <head> or via GTM.',
      });
    }

    if (maxJsInit <= 1) {
      return createAuditCheck({
        id: 'tracking.no_duplicate_init',
        category: 'tracking',
        title: 'No Duplicate Pixel Initialization',
        status: 'pass',
        maxPoints: 16,
        summary: 'No duplicate JavaScript pixel initializations detected.',
        evidence: nonShopifyPixels.map(
          (p) => `${p.vendor} ${p.id}: ${p.jsInitCount} JS init(s)`
        ),
        remediation: 'Keep single-source initialization to avoid inflated conversion counts.',
      });
    }

    if (maxJsInit === 2) {
      return createAuditCheck({
        id: 'tracking.no_duplicate_init',
        category: 'tracking',
        title: 'No Duplicate Pixel Initialization',
        status: 'warn',
        maxPoints: 16,
        summary: 'A pixel/container is initialized twice in JS, risking double-counted events.',
        evidence: duplicatedPixels.map(
          (p) => `${p.vendor} ${p.id} initialized ${p.jsInitCount} times`
        ),
        remediation:
          'Remove the duplicate inline snippet or disable overlapping theme/app pixel injections.',
      });
    }

    return createAuditCheck({
      id: 'tracking.no_duplicate_init',
      category: 'tracking',
      title: 'No Duplicate Pixel Initialization',
      status: 'fail',
      maxPoints: 16,
      summary: `Pixel initialized ${maxJsInit} times in JS; severe event inflation risk.`,
      evidence: duplicatedPixels.map(
        (p) => `${p.vendor} ${p.id} initialized ${p.jsInitCount} times`
      ),
      remediation:
        'Consolidate pixel loading into one place (either native Shopify Web Pixels or GTM, never both).',
    });
  })();

  // 5. Legacy Universal Analytics Removal (10 pts)
  const hasModernTag =
    nonShopifyPixels.some((p) => p.vendor !== 'ua') || hasShopifyWebPixel;
  const legacyUaCheck = (() => {
    if (nonShopifyPixels.length === 0 && !hasShopifyWebPixel) {
      return createAuditCheck({
        id: 'tracking.no_legacy_ua',
        category: 'tracking',
        title: 'Deprecated Universal Analytics Check',
        status: 'fail',
        maxPoints: 10,
        summary: 'No modern tracking tags present.',
        evidence: ['0 modern tracking tags detected.'],
        remediation: 'Add GA4 (G-*) rather than deprecated UA-* tags.',
      });
    }

    if (legacyUa.length === 0) {
      return createAuditCheck({
        id: 'tracking.no_legacy_ua',
        category: 'tracking',
        title: 'Deprecated Universal Analytics Check',
        status: 'pass',
        maxPoints: 10,
        summary: 'No deprecated Universal Analytics (UA-) scripts detected.',
        evidence: ['Zero UA- properties found.'],
        remediation: 'No action needed.',
      });
    }

    if (hasModernTag) {
      return createAuditCheck({
        id: 'tracking.no_legacy_ua',
        category: 'tracking',
        title: 'Deprecated Universal Analytics Check',
        status: 'warn',
        maxPoints: 10,
        summary: 'Legacy Universal Analytics (UA-) tag still present alongside modern tags.',
        evidence: legacyUa.map((p) => `Legacy ${p.id} (${p.evidence})`),
        remediation: 'Remove sunsetted UA-* snippets to eliminate dead requests.',
      });
    }

    return createAuditCheck({
      id: 'tracking.no_legacy_ua',
      category: 'tracking',
      title: 'Deprecated Universal Analytics Check',
      status: 'fail',
      maxPoints: 10,
      summary: 'Page relies exclusively on sunsetted Universal Analytics (UA-).',
      evidence: legacyUa.map((p) => `Legacy ${p.id}`),
      remediation: 'Migrate immediately to GA4 (G-XXXXXXXXXX).',
    });
  })();

  // 6. Noscript Fallback or Shopify Web Pixel Context (10 pts)
  const hasGtmOrMeta = pixels.some(
    (p) => p.vendor === 'gtm' || p.vendor === 'meta'
  );
  const noscriptCheck = (() => {
    if (nonShopifyPixels.length === 0 && !hasShopifyWebPixel) {
      return createAuditCheck({
        id: 'tracking.noscript_or_platform_context',
        category: 'tracking',
        title: 'Noscript Fallback / Shopify Pixel Context',
        status: 'fail',
        maxPoints: 10,
        summary: 'No tracking fallback or managed storefront pixel context detected.',
        evidence: ['Neither <noscript> tracking fallbacks nor Shopify Web Pixels found.'],
        remediation: 'Include <noscript> tags for GTM/Meta or enable Shopify Web Pixels.',
      });
    }

    if (hasGtmNoscript || hasMetaNoscript || hasShopifyWebPixel) {
      const evidence: string[] = [];
      if (hasGtmNoscript) evidence.push('GTM <noscript> iframe detected');
      if (hasMetaNoscript) evidence.push('Meta Pixel <noscript> beacon detected');
      if (hasShopifyWebPixel) evidence.push('Shopify Web Pixel sandbox context detected');
      return createAuditCheck({
        id: 'tracking.noscript_or_platform_context',
        category: 'tracking',
        title: 'Noscript Fallback / Shopify Pixel Context',
        status: 'pass',
        maxPoints: 10,
        summary: 'Resilient tracking fallback or managed Shopify Web Pixel setup verified.',
        evidence,
        remediation: 'Maintain fallback beacons or Shopify Web Pixels across theme updates.',
      });
    }

    if (hasGtmOrMeta) {
      return createAuditCheck({
        id: 'tracking.noscript_or_platform_context',
        category: 'tracking',
        title: 'Noscript Fallback / Shopify Pixel Context',
        status: 'warn',
        maxPoints: 10,
        summary: 'GTM/Meta JS script found without a matching <noscript> fallback beacon.',
        evidence: ['JS tracking initialized without <noscript> iframe/img fallback.'],
        remediation:
          'Add the standard <noscript> snippet immediately after the opening <body> tag.',
      });
    }

    return createAuditCheck({
      id: 'tracking.noscript_or_platform_context',
      category: 'tracking',
      title: 'Noscript Fallback / Shopify Pixel Context',
      status: 'pass',
      maxPoints: 10,
      summary: 'Direct analytics tag configured cleanly without missing noscript requirements.',
      evidence: nonShopifyPixels.map((p) => `${p.vendor}: ${p.id}`),
      remediation: 'No fallback action required for gtag-only configurations.',
    });
  })();

  return [
    primaryAnalyticsCheck,
    adPixelCheck,
    validIdsCheck,
    duplicateInitCheck,
    legacyUaCheck,
    noscriptCheck,
  ];
}
