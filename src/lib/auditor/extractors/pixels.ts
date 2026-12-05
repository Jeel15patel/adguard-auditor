import type { CheerioAPI } from 'cheerio';

import {
  extractShopifySignals,
  type ShopifyExtractionResult,
} from '@/lib/auditor/extractors/shopify';
import type {
  DetectedPixel,
  PixelDetectionMethod,
  PixelSourceContext,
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

function isLiquidTemplateToken(value: string): boolean {
  return value.includes('{{') || value.includes('}}') || value.includes('{%');
}

interface VendorIdRule {
  placeholderRegex: RegExp;
  validRegex: RegExp;
}

const VENDOR_ID_RULES: Record<
  Exclude<PixelVendor, 'shopify' | 'ua'>,
  VendorIdRule
> = {
  ga4: {
    placeholderRegex: /^G-(?:X+|0+|1234567890|TEST|DEMO|YOUR)/i,
    validRegex: /^G-[A-Z0-9]{6,12}$/i,
  },
  gtm: {
    placeholderRegex: /^GTM-(?:X+|0+|12345|TEST|DEMO|YOUR)/i,
    validRegex: /^GTM-[A-Z0-9]{5,10}$/i,
  },
  meta: {
    placeholderRegex:
      /^(?:0+|1+|123456789012345|1234567890123456|YOUR_PIXEL_ID|PIXEL_ID|TEST.*)$/i,
    validRegex: /^\d{15,16}$/,
  },
  google_ads: {
    placeholderRegex: /^AW-(?:X+|0+|123456789|1234567890|TEST|DEMO)/i,
    validRegex: /^AW-\d{7,12}$/i,
  },
  tiktok: {
    placeholderRegex: /^(?:X+|0+|YOUR_PIXEL.*|TEST.*|DEMO.*)$/i,
    validRegex: /^[A-Z0-9]{15,24}$/i,
  },
  pinterest: {
    placeholderRegex: /^(?:0+|1234567890123|YOUR_TAG_ID|TEST.*)$/i,
    validRegex: /^\d{10,16}$/,
  },
  snapchat: {
    placeholderRegex: /^(?:00000000-0000-0000-0000-000000000000|YOUR_PIXEL.*)$/i,
    validRegex: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  },
  linkedin: {
    placeholderRegex: /^(?:0+|1234567|YOUR_PARTNER.*)$/i,
    validRegex: /^\d{5,10}$/,
  },
  bing: {
    placeholderRegex: /^(?:0+|12345678|YOUR_UET.*)$/i,
    validRegex: /^\d{6,12}$/,
  },
  reddit: {
    placeholderRegex: /^(?:t2_0+|t2_test.*|YOUR_PIXEL.*)$/i,
    validRegex: /^t2_[a-z0-9]{4,16}$/i,
  },
};

function classifyVendorId(
  vendor: Exclude<PixelVendor, 'shopify' | 'ua'>,
  id: string
): PixelValidationStatus {
  const rule = VENDOR_ID_RULES[vendor];
  if (rule.placeholderRegex.test(id)) return 'placeholder';
  if (rule.validRegex.test(id)) return 'valid';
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
    sourceContext?: PixelSourceContext;
    events?: string[];
  }): void {
    const normalizedId =
      params.vendor === 'shopify' || params.vendor === 'meta' || params.vendor === 'reddit'
        ? params.id.trim()
        : params.id.trim().toUpperCase();
    const key = `${params.vendor}:${normalizedId}`;
    const existing = this.entries.get(key);

    if (existing) {
      existing.occurrences += 1;
      if (params.isJsInit) {
        existing.jsInitCount += 1;
      }
      if (params.events?.length) {
        existing.events = Array.from(
          new Set([...(existing.events ?? []), ...params.events])
        );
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
      ...(params.events?.length ? { events: Array.from(new Set(params.events)) } : {}),
      ...(params.sourceContext ? { sourceContext: params.sourceContext } : {}),
    });
  }

  attachEvents(vendor: PixelVendor, events: string[]) {
    if (events.length === 0) return;
    for (const entry of this.entries.values()) {
      if (entry.vendor === vendor) {
        entry.events = Array.from(
          new Set([...(entry.events ?? []), ...events])
        );
      }
    }
  }

  values(): DetectedPixel[] {
    return Array.from(this.entries.values());
  }
}

export interface PixelExtractionResult {
  pixels: DetectedPixel[];
  shopify: ShopifyExtractionResult;
  isShopifyDetected: boolean;
  hasGtmNoscript: boolean;
  hasMetaNoscript: boolean;
  hasShopifyWebPixel: boolean;
  hasServerSideGtmHint: boolean;
  detectedConversionEvents: string[];
}

const INLINE_GTAG_PATTERNS: ReadonlyArray<{
  vendor: 'ga4' | 'google_ads' | 'ua';
  regex: RegExp;
  isLegacy?: boolean;
}> = [
  {
    vendor: 'ga4',
    regex: /gtag\(\s*['"]config['"]\s*,\s*['"](G-[A-Za-z0-9_-]+)['"]/gi,
  },
  {
    vendor: 'google_ads',
    regex: /gtag\(\s*['"]config['"]\s*,\s*['"](AW-[A-Za-z0-9_-]+)['"]/gi,
  },
  {
    vendor: 'ua',
    regex: /(?:ga\(\s*['"]create['"]\s*,|gtag\(\s*['"]config['"]\s*,)\s*['"](UA-\d{4,10}-\d{1,4})['"]/gi,
    isLegacy: true,
  },
];

/**
 * Extracts and validates tracking pixels, tag containers, conversion events,
 * sGTM transport URLs, and Shopify Web Pixels.
 */
export function extractPixels(
  $: CheerioAPI,
  rawHtmlOverride?: string
): PixelExtractionResult {
  const rawHtml = rawHtmlOverride ?? $.html();
  const shopify = extractShopifySignals($, rawHtml);
  const acc = new PixelAccumulator();

  let hasGtmNoscript = false;
  let hasMetaNoscript = false;
  let hasServerSideGtmHint = false;
  const metaEvents: string[] = [];
  const ga4Events: string[] = [];
  const tiktokEvents: string[] = [];
  const pinterestEvents: string[] = [];

  // Record Shopify storefront & sandboxed Web Pixel configs first
  if (shopify.isShopifyDetected) {
    acc.add({
      vendor: 'shopify',
      id: shopify.shopDomain ?? 'shopify-storefront',
      status: 'valid',
      detectionMethod: 'shopify_global',
      isJsInit: false,
      sourceContext: shopify.hasShopifyWebPixel ? 'shopify_web_pixel' : 'theme',
      evidence: shopify.shopDomain
        ? `Shopify.shop = "${shopify.shopDomain}"`
        : 'Shopify storefront assets/sections detected',
    });
  }

  for (const wp of shopify.webPixels) {
    if (isLiquidTemplateToken(wp.id) || wp.vendor === 'shopify' || wp.vendor === 'ua') {
      continue;
    }
    acc.add({
      vendor: wp.vendor,
      id: wp.id,
      status: classifyVendorId(wp.vendor, wp.id),
      detectionMethod: 'shopify_global',
      isJsInit: true,
      sourceContext: 'shopify_web_pixel',
      evidence: wp.evidence,
    });
  }

  // 1. Inspect external <script src="..."> tags
  const scriptSrcGtmIds = new Set<string>();
  $('script[src]').each((_idx, el) => {
    const src = $(el).attr('src')?.trim() ?? '';
    if (!src || isLiquidTemplateToken(src)) return;

    const gtagMatch = src.match(/\/gtag\/js\?(?:[^"']*&)?id=([A-Za-z0-9_-]+)/i);
    if (gtagMatch?.[1]) {
      const id = gtagMatch[1];
      if (!/googletagmanager\.com/i.test(src)) {
        hasServerSideGtmHint = true;
      }
      if (/^G-/i.test(id)) {
        acc.add({
          vendor: 'ga4',
          id,
          status: classifyVendorId('ga4', id),
          detectionMethod: 'script_src',
          isJsInit: false,
          sourceContext: 'theme',
          evidence: `<script src="${src}">`,
        });
      } else if (/^AW-/i.test(id)) {
        acc.add({
          vendor: 'google_ads',
          id,
          status: classifyVendorId('google_ads', id),
          detectionMethod: 'script_src',
          isJsInit: false,
          sourceContext: 'theme',
          evidence: `<script src="${src}">`,
        });
      } else if (/^UA-/i.test(id)) {
        acc.add({
          vendor: 'ua',
          id,
          status: 'legacy',
          detectionMethod: 'script_src',
          isJsInit: false,
          sourceContext: 'theme',
          evidence: `<script src="${src}">`,
        });
      }
    }

    const gtmMatch = src.match(/\/gtm\.js\?(?:[^"']*&)?id=([A-Za-z0-9_-]+)/i);
    if (gtmMatch?.[1]) {
      if (!/googletagmanager\.com/i.test(src)) {
        hasServerSideGtmHint = true;
      }
      scriptSrcGtmIds.add(gtmMatch[1].toUpperCase());
      acc.add({
        vendor: 'gtm',
        id: gtmMatch[1],
        status: classifyVendorId('gtm', gtmMatch[1]),
        detectionMethod: 'script_src',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: `<script src="${src}">`,
      });
    }

    const ttMatch = src.match(/analytics\.tiktok\.com\/[^"']*[?&]sdkid=([A-Za-z0-9_-]+)/i);
    if (ttMatch?.[1]) {
      acc.add({
        vendor: 'tiktok',
        id: ttMatch[1],
        status: classifyVendorId('tiktok', ttMatch[1]),
        detectionMethod: 'script_src',
        isJsInit: false,
        sourceContext: 'theme',
        evidence: `<script src="${src}">`,
      });
    }

    const bingMatch = src.match(/bat\.bing\.com\/[^"']*[?&]ti=([0-9]+)/i);
    if (bingMatch?.[1]) {
      acc.add({
        vendor: 'bing',
        id: bingMatch[1],
        status: classifyVendorId('bing', bingMatch[1]),
        detectionMethod: 'script_src',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: `<script src="${src}">`,
      });
    }
  });

  // 2. Inspect inline <script> blocks
  $('script:not([src])').each((_idx, el) => {
    const code = $(el).html() ?? '';
    if (!code.trim()) return;

    if (/transport_url\s*:/i.test(code) || /server_container_url\s*:/i.test(code)) {
      hasServerSideGtmHint = true;
    }

    for (const pattern of INLINE_GTAG_PATTERNS) {
      for (const match of code.matchAll(pattern.regex)) {
        const id = match[1];
        if (!id || isLiquidTemplateToken(id)) continue;
        acc.add({
          vendor: pattern.vendor,
          id,
          status: pattern.isLegacy
            ? 'legacy'
            : classifyVendorId(pattern.vendor as 'ga4' | 'google_ads', id),
          detectionMethod: 'inline_script',
          isJsInit: true,
          sourceContext: 'theme',
          evidence: match[0],
        });
      }
    }

    if (/(?:gtm\.js|gtm\.start)/i.test(code)) {
      for (const match of code.matchAll(
        /(?:gtm\.js\?(?:[^"']*&)?id=|['"](?:dataLayer|[a-zA-Z0-9_$]+)['"]\s*,\s*['"])(GTM-[A-Z0-9_-]{2,15})['"]?/gi
      )) {
        const id = match[1];
        if (!id || isLiquidTemplateToken(id)) continue;
        const alreadyCountedViaSrc = scriptSrcGtmIds.has(id.toUpperCase());
        acc.add({
          vendor: 'gtm',
          id,
          status: classifyVendorId('gtm', id),
          detectionMethod: 'inline_script',
          isJsInit: !alreadyCountedViaSrc,
          sourceContext: 'theme',
          evidence: `GTM bootstrap ('${id}')`,
        });
      }
    }

    for (const match of code.matchAll(
      /fbq\(\s*['"]init['"]\s*,\s*(?:['"]([^'"]+)['"]|(\d+))/gi
    )) {
      const id = match[1] ?? match[2];
      if (!id || isLiquidTemplateToken(id)) continue;
      acc.add({
        vendor: 'meta',
        id,
        status: classifyVendorId('meta', id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: match[0],
      });
    }

    for (const match of code.matchAll(/ttq\.load\(\s*['"]([^'"]+)['"]/gi)) {
      const id = match[1];
      if (!id || isLiquidTemplateToken(id)) continue;
      acc.add({
        vendor: 'tiktok',
        id,
        status: classifyVendorId('tiktok', id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: match[0],
      });
    }

    for (const match of code.matchAll(/pintrk\(\s*['"]load['"]\s*,\s*['"]([^'"]+)['"]/gi)) {
      const id = match[1];
      if (!id || isLiquidTemplateToken(id)) continue;
      acc.add({
        vendor: 'pinterest',
        id,
        status: classifyVendorId('pinterest', id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: match[0],
      });
    }

    for (const match of code.matchAll(/snaptr\(\s*['"]init['"]\s*,\s*['"]([^'"]+)['"]/gi)) {
      const id = match[1];
      if (!id || isLiquidTemplateToken(id)) continue;
      acc.add({
        vendor: 'snapchat',
        id,
        status: classifyVendorId('snapchat', id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: match[0],
      });
    }

    for (const match of code.matchAll(
      /_linkedin_partner_id\s*=\s*['"]?(\d+)['"]?/gi
    )) {
      const id = match[1];
      if (!id) continue;
      acc.add({
        vendor: 'linkedin',
        id,
        status: classifyVendorId('linkedin', id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: match[0],
      });
    }

    for (const match of code.matchAll(/rdt\(\s*['"]init['"]\s*,\s*['"]([^'"]+)['"]/gi)) {
      const id = match[1];
      if (!id || isLiquidTemplateToken(id)) continue;
      acc.add({
        vendor: 'reddit',
        id,
        status: classifyVendorId('reddit', id),
        detectionMethod: 'inline_script',
        isJsInit: true,
        sourceContext: 'theme',
        evidence: match[0],
      });
    }

    // Conversion / PageView events
    for (const match of code.matchAll(/fbq\(\s*['"]track(?:Custom)?['"]\s*,\s*['"]([A-Za-z0-9_]+)['"]/gi)) {
      if (match[1]) metaEvents.push(match[1]);
    }
    for (const match of code.matchAll(/gtag\(\s*['"]event['"]\s*,\s*['"]([A-Za-z0-9_]+)['"]/gi)) {
      if (match[1]) ga4Events.push(match[1]);
    }
    for (const match of code.matchAll(/ttq\.track\(\s*['"]([A-Za-z0-9_]+)['"]/gi)) {
      if (match[1]) tiktokEvents.push(match[1]);
    }
    for (const match of code.matchAll(/pintrk\(\s*['"]track['"]\s*,\s*['"]([A-Za-z0-9_]+)['"]/gi)) {
      if (match[1]) pinterestEvents.push(match[1]);
    }
  });

  // 3. Inspect <noscript> fallback blocks
  $('noscript').each((_idx, el) => {
    const html = $(el).html() ?? '';
    if (!html) return;

    const gtmNoscript = html.match(/\/ns\.html\?(?:[^"']*&)?id=([A-Za-z0-9_-]+)/i);
    if (gtmNoscript?.[1] && !isLiquidTemplateToken(gtmNoscript[1])) {
      hasGtmNoscript = true;
      acc.add({
        vendor: 'gtm',
        id: gtmNoscript[1],
        status: classifyVendorId('gtm', gtmNoscript[1]),
        detectionMethod: 'noscript',
        isJsInit: false,
        sourceContext: 'theme',
        evidence: `<noscript> GTM iframe (${gtmNoscript[1]})`,
      });
    }

    const fbNoscript = html.match(/facebook\.com\/tr\?(?:[^"']*&)?id=([A-Za-z0-9_-]+)/i);
    if (fbNoscript?.[1] && !isLiquidTemplateToken(fbNoscript[1])) {
      hasMetaNoscript = true;
      acc.add({
        vendor: 'meta',
        id: fbNoscript[1],
        status: classifyVendorId('meta', fbNoscript[1]),
        detectionMethod: 'noscript',
        isJsInit: false,
        sourceContext: 'theme',
        evidence: `<noscript> Meta Pixel img (${fbNoscript[1]})`,
      });
    }
  });

  acc.attachEvents('meta', metaEvents);
  acc.attachEvents('ga4', ga4Events);
  acc.attachEvents('tiktok', tiktokEvents);
  acc.attachEvents('pinterest', pinterestEvents);

  const detectedConversionEvents = Array.from(
    new Set([...metaEvents, ...ga4Events, ...tiktokEvents, ...pinterestEvents])
  );

  return {
    pixels: acc.values(),
    shopify,
    isShopifyDetected: shopify.isShopifyDetected,
    hasGtmNoscript,
    hasMetaNoscript,
    hasShopifyWebPixel: shopify.hasShopifyWebPixel,
    hasServerSideGtmHint,
    detectedConversionEvents,
  };
}
