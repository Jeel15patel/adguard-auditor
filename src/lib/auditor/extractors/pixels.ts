import type { CheerioAPI } from 'cheerio';

import type {
  DetectedPixel,
  PixelDetectionMethod,
  PixelValidationStatus,
  PixelVendor,
} from '@/lib/types/audit';

const MAX_EVIDENCE_LENGTH = 160;

function sanitizeSnippet(raw: string): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (normalized.length <= MAX_EVIDENCE_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_EVIDENCE_LENGTH - 3)}...`;
}

function classifyGa4Id(id: string): PixelValidationStatus {
  if (/^G-(?:X+|0+|1234567890|TEST|DEMO|YOUR)/i.test(id)) {
    return 'placeholder';
  }
  if (/^G-[A-Z0-9]{6,12}$/i.test(id)) {
    return 'valid';
  }
  return 'malformed';
}

function classifyGtmId(id: string): PixelValidationStatus {
  if (/^GTM-(?:X+|0+|12345|TEST|DEMO|YOUR)/i.test(id)) {
    return 'placeholder';
  }
  if (/^GTM-[A-Z0-9]{5,10}$/i.test(id)) {
    return 'valid';
  }
  return 'malformed';
}

function classifyMetaId(id: string): PixelValidationStatus {
  if (
    /^(?:0+|1+|123456789012345|1234567890123456|YOUR_PIXEL_ID|PIXEL_ID|TEST.*)$/i.test(
      id
    )
  ) {
    return 'placeholder';
  }
  if (/^\d{15,16}$/.test(id)) {
    return 'valid';
  }
  return 'malformed';
}

function classifyGoogleAdsId(id: string): PixelValidationStatus {
  if (/^AW-(?:X+|0+|123456789|1234567890|TEST|DEMO)/i.test(id)) {
    return 'placeholder';
  }
  if (/^AW-\d{7,12}$/i.test(id)) {
    return 'valid';
  }
  return 'malformed';
}

function classifyTikTokId(id: string): PixelValidationStatus {
  if (/^(?:X+|0+|YOUR_PIXEL.*|TEST.*|DEMO.*)$/i.test(id)) {
    return 'placeholder';
  }
  if (/^[A-Z0-9]{15,24}$/i.test(id)) {
    return 'valid';
  }
  return 'malformed';
}

class PixelAccumulator {
  private readonly entries = new Map<string, DetectedPixel>();

  add(params: {
    vendor: PixelVendor;
    id: string;
    status: PixelValidationStatus;
    detectionMethod: PixelDetectionMethod;
    isJsInit: boolean;
    evidence: string;
  }): void {
    const normalizedId =
      params.vendor === 'shopify' || params.vendor === 'meta'
        ? params.id.trim()
        : params.id.trim().toUpperCase();
    const key = `${params.vendor}:${normalizedId}`;
    const existing = this.entries.get(key);

    if (existing) {
      existing.occurrences += 1;
      if (params.isJsInit) {
        existing.jsInitCount += 1;
      }
      return;
    }

    this.entries.set(key, {
      vendor: params.vendor,
      id: normalizedId,
      status: params.status,
      detectionMethod: params.detectionMethod,
      occurrences: 1,
      jsInitCount: params.isJsInit ? 1 : 0,
      evidence: sanitizeSnippet(params.evidence),
    });
  }

  values(): DetectedPixel[] {
    return Array.from(this.entries.values());
  }
}

export interface PixelExtractionResult {
  pixels: DetectedPixel[];
  isShopifyDetected: boolean;
  hasGtmNoscript: boolean;
  hasMetaNoscript: boolean;
  hasShopifyWebPixel: boolean;
}

/**
 * Extracts and validates tracking pixels, tag containers, and Shopify signals
 * across script tags, inline JS, meta tags, and noscript fallbacks.
 */
export function extractPixels($: CheerioAPI): PixelExtractionResult {
  const acc = new PixelAccumulator();
  let isShopifyDetected = false;
  let hasGtmNoscript = false;
  let hasMetaNoscript = false;
  let hasShopifyWebPixel = false;

  // 1. Inspect external <script src="..."> tags
  $('script[src]').each((_idx, el) => {
    const src = $(el).attr('src')?.trim() ?? '';
    if (!src) return;

    const gtagMatch = src.match(/googletagmanager\.com\/gtag\/js\?[^"']*id=([A-Za-z0-9_-]+)/i);
    if (gtagMatch?.[1]) {
      const id = gtagMatch[1];
      if (/^G-/i.test(id)) {
        acc.add({
          vendor: 'ga4',
          id,
          status: classifyGa4Id(id),
          detectionMethod: 'script_src',
          isJsInit: false,
          evidence: `<script src="${src}">`,
        });
      } else if (/^AW-/i.test(id)) {
        acc.add({
          vendor: 'google_ads',
          id,
          status: classifyGoogleAdsId(id),
          detectionMethod: 'script_src',
          isJsInit: false,
          evidence: `<script src="${src}">`,
        });
      } else if (/^UA-/i.test(id)) {
        acc.add({
          vendor: 'ua',
          id,
          status: 'legacy',
          detectionMethod: 'script_src',
          isJsInit: false,
          evidence: `<script src="${src}">`,
        });
      }
    }

    const gtmMatch = src.match(/googletagmanager\.com\/gtm\.js\?[^"']*id=([A-Za-z0-9_-]+)/i);
    if (gtmMatch?.[1]) {
      acc.add({
        vendor: 'gtm',
        id: gtmMatch[1],
        status: classifyGtmId(gtmMatch[1]),
        detectionMethod: 'script_src',
        isJsInit: true,
        evidence: `<script src="${src}">`,
      });
    }

    if (/cdn\.shopify\.com/i.test(src) || /shopifycloud\.com/i.test(src)) {
      isShopifyDetected = true;
      if (/web-pixels|trekkie|shopify-perf-kit/i.test(src)) {
        hasShopifyWebPixel = true;
      }
    }

    const ttMatch = src.match(/analytics\.tiktok\.com\/.*sdkid=([A-Za-z0-9_-]+)/i);
    if (ttMatch?.[1]) {
      acc.add({
        vendor: 'tiktok',
        id: ttMatch[1],
        status: classifyTikTokId(ttMatch[1]),
        detectionMethod: 'script_src',
        isJsInit: false,
        evidence: `<script src="${src}">`,
      });
    }
  });

  // 2. Inspect inline <script> blocks
  $('script:not([src])').each((_idx, el) => {
    const code = $(el).html() ?? '';
    if (!code.trim()) return;

    // Shopify globals & Web Pixels
    const shopifyShopMatch = code.match(/Shopify\.shop\s*=\s*['"]([^'"]+)['"]/i);
    if (
      shopifyShopMatch?.[1] ||
      /Shopify\.theme|Shopify\.analytics|webPixelsManagerAPI/i.test(code)
    ) {
      isShopifyDetected = true;
      if (/Shopify\.analytics|webPixelsManagerAPI|trekkie/i.test(code)) {
        hasShopifyWebPixel = true;
      }
      acc.add({
        vendor: 'shopify',
        id: shopifyShopMatch?.[1] ?? 'shopify-storefront',
        status: 'valid',
        detectionMethod: 'shopify_global',
        isJsInit: false,
        evidence: shopifyShopMatch?.[0] ?? 'Shopify storefront analytics/global detected',
      });
    }

    // GA4 gtag('config', 'G-...') or direct G- IDs in inline gtag/GTM snippets
    for (const match of code.matchAll(
      /gtag\(\s*['"]config['"]\s*,\s*['"](G-[A-Za-z0-9_-]+)['"]/gi
    )) {
      const id = match[1];
      if (!id) continue;
      acc.add({
        vendor: 'ga4',
        id,
        status: classifyGa4Id(id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        evidence: match[0],
      });
    }

    // Google Ads AW-...
    for (const match of code.matchAll(
      /gtag\(\s*['"]config['"]\s*,\s*['"](AW-[A-Za-z0-9_-]+)['"]/gi
    )) {
      const id = match[1];
      if (!id) continue;
      acc.add({
        vendor: 'google_ads',
        id,
        status: classifyGoogleAdsId(id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        evidence: match[0],
      });
    }

    // Legacy UA-...
    for (const match of code.matchAll(
      /(?:ga\(\s*['"]create['"]\s*,|gtag\(\s*['"]config['"]\s*,)\s*['"](UA-\d{4,10}-\d{1,4})['"]/gi
    )) {
      const id = match[1];
      if (!id) continue;
      acc.add({
        vendor: 'ua',
        id,
        status: 'legacy',
        detectionMethod: 'inline_script',
        isJsInit: true,
        evidence: match[0],
      });
    }

    // GTM inline loader: (w,d,s,l,i){...}(window,document,'script','dataLayer','GTM-...')
    for (const match of code.matchAll(
      /['"](GTM-[A-Z0-9_-]{2,15})['"]/gi
    )) {
      const id = match[1];
      if (!id) continue;
      const isBootstrap = /googletagmanager\.com\/gtm\.js/i.test(code) || /dataLayer/i.test(code);
      if (isBootstrap) {
        acc.add({
          vendor: 'gtm',
          id,
          status: classifyGtmId(id),
          detectionMethod: 'inline_script',
          isJsInit: true,
          evidence: `GTM bootstrap ('${id}')`,
        });
      }
    }

    // Meta Pixel fbq('init', '...')
    for (const match of code.matchAll(
      /fbq\(\s*['"]init['"]\s*,\s*['"]?([A-Za-z0-9_-]+)['"]?/gi
    )) {
      const id = match[1];
      if (!id) continue;
      acc.add({
        vendor: 'meta',
        id,
        status: classifyMetaId(id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        evidence: match[0],
      });
    }

    // TikTok ttq.load('...')
    for (const match of code.matchAll(
      /ttq\.load\(\s*['"]([^'"]+)['"]/gi
    )) {
      const id = match[1];
      if (!id) continue;
      acc.add({
        vendor: 'tiktok',
        id,
        status: classifyTikTokId(id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        evidence: match[0],
      });
    }
  });

  // 3. Inspect <noscript> fallback blocks (GTM iframe & Meta Pixel img)
  $('noscript').each((_idx, el) => {
    const html = $(el).html() ?? '';
    if (!html) return;

    const gtmNoscript = html.match(/googletagmanager\.com\/ns\.html\?[^"']*id=([A-Za-z0-9_-]+)/i);
    if (gtmNoscript?.[1]) {
      hasGtmNoscript = true;
      acc.add({
        vendor: 'gtm',
        id: gtmNoscript[1],
        status: classifyGtmId(gtmNoscript[1]),
        detectionMethod: 'noscript',
        isJsInit: false,
        evidence: `<noscript> GTM iframe (${gtmNoscript[1]})`,
      });
    }

    const fbNoscript = html.match(/facebook\.com\/tr\?[^"']*id=([A-Za-z0-9_-]+)/i);
    if (fbNoscript?.[1]) {
      hasMetaNoscript = true;
      acc.add({
        vendor: 'meta',
        id: fbNoscript[1],
        status: classifyMetaId(fbNoscript[1]),
        detectionMethod: 'noscript',
        isJsInit: false,
        evidence: `<noscript> Meta Pixel img (${fbNoscript[1]})`,
      });
    }
  });

  // 4. Inspect Shopify domain/section signals if not already recorded via inline script
  if (!isShopifyDetected) {
    const hasShopifyAssets =
      $('link[href*="cdn.shopify.com"], script[src*="cdn.shopify.com"], [id^="shopify-section-"], meta[name="shopify-checkout-api-token"]')
        .length > 0;
    if (hasShopifyAssets) {
      isShopifyDetected = true;
    }
  }

  if (isShopifyDetected && !acc.values().some((p) => p.vendor === 'shopify')) {
    acc.add({
      vendor: 'shopify',
      id: 'shopify-storefront',
      status: 'valid',
      detectionMethod: 'shopify_global',
      isJsInit: false,
      evidence: 'Shopify storefront assets/sections detected',
    });
  }

  return {
    pixels: acc.values(),
    isShopifyDetected,
    hasGtmNoscript,
    hasMetaNoscript,
    hasShopifyWebPixel,
  };
}
