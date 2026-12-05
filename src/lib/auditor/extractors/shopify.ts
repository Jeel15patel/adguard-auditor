import type { CheerioAPI } from 'cheerio';

import type { PixelVendor } from '@/lib/types/audit';

export interface ShopifyWebPixelConfig {
  vendor: PixelVendor;
  id: string;
  evidence: string;
}

export interface ShopifyExtractionResult {
  isShopifyDetected: boolean;
  shopDomain?: string;
  themeName?: string;
  currency?: string;
  isPasswordProtected: boolean;
  liquidTemplatesDetected: boolean;
  hasShopifyWebPixel: boolean;
  webPixels: ShopifyWebPixelConfig[];
}

function tryMapWebPixelApp(
  name: string,
  configRaw: Record<string, unknown>
): ShopifyWebPixelConfig | null {
  const lowerName = name.toLowerCase();
  const candidates = [
    configRaw.pixel_id,
    configRaw.pixelId,
    configRaw.measurement_id,
    configRaw.measurementId,
    configRaw.id,
    configRaw.tagId,
    configRaw.accountId,
  ]
    .filter((v): v is string | number => typeof v === 'string' || typeof v === 'number')
    .map((v) => String(v).trim())
    .filter(Boolean);

  const id = candidates[0];
  if (!id) return null;

  if (lowerName.includes('facebook') || lowerName.includes('meta') || /^\d{15,16}$/.test(id)) {
    return {
      vendor: 'meta',
      id,
      evidence: `Shopify Web Pixel (${name}: ${id})`,
    };
  }
  if (/^G-[A-Z0-9]+$/i.test(id) || lowerName.includes('google') || lowerName.includes('ga4')) {
    if (/^AW-/i.test(id)) {
      return { vendor: 'google_ads', id, evidence: `Shopify Web Pixel (${name}: ${id})` };
    }
    return { vendor: 'ga4', id, evidence: `Shopify Web Pixel (${name}: ${id})` };
  }
  if (lowerName.includes('tiktok')) {
    return { vendor: 'tiktok', id, evidence: `Shopify Web Pixel (${name}: ${id})` };
  }
  if (lowerName.includes('pinterest')) {
    return { vendor: 'pinterest', id, evidence: `Shopify Web Pixel (${name}: ${id})` };
  }
  if (lowerName.includes('snap')) {
    return { vendor: 'snapchat', id, evidence: `Shopify Web Pixel (${name}: ${id})` };
  }
  return null;
}

/**
 * Extracts Shopify storefront metadata, Web Pixels sandbox IDs,
 * password-protection gates, and raw Liquid template markers.
 */
export function extractShopifySignals(
  $: CheerioAPI,
  rawHtml: string
): ShopifyExtractionResult {
  let isShopifyDetected = false;
  let shopDomain: string | undefined;
  let themeName: string | undefined;
  let currency: string | undefined;
  let hasShopifyWebPixel = false;
  const webPixels: ShopifyWebPixelConfig[] = [];

  const liquidTemplatesDetected =
    /\{\{\s*[a-zA-Z0-9_.'"\s|:-]+\s*\}\}|\{%\s*(?:if|for|render|include|section|assign|capture)\b/.test(
      rawHtml
    );

  // Check Shopify assets, sections, and meta tags
  if (
    $(
      'link[href*="cdn.shopify.com"], script[src*="cdn.shopify.com"], script[src*="shopifycloud.com"], [id^="shopify-section-"], meta[name="shopify-checkout-api-token" i]'
    ).length > 0
  ) {
    isShopifyDetected = true;
  }

  $('script[src]').each((_idx, el) => {
    const src = $(el).attr('src') ?? '';
    if (/cdn\.shopify\.com|shopifycloud\.com/i.test(src)) {
      isShopifyDetected = true;
      if (/web-pixels|trekkie|shopify-perf-kit/i.test(src)) {
        hasShopifyWebPixel = true;
      }
    }
  });

  // Parse <script id="web-pixels-manager-setup"> or inline Shopify globals
  $('script:not([src])').each((_idx, el) => {
    const scriptId = ($(el).attr('id') ?? '').trim();
    const code = $(el).html() ?? '';
    if (!code.trim()) return;

    const shopMatch = code.match(/Shopify\.shop\s*=\s*['"]([^'"]+)['"]/i);
    if (shopMatch?.[1]) {
      isShopifyDetected = true;
      shopDomain = shopMatch[1];
    }

    const themeMatch = code.match(/Shopify\.theme\s*=\s*\{[^}]*name:\s*['"]([^'"]+)['"]/i);
    if (themeMatch?.[1]) {
      isShopifyDetected = true;
      themeName = themeMatch[1];
    }

    const currencyMatch = code.match(/Shopify\.currency\s*=\s*\{[^}]*active:\s*['"]([A-Z]{3})['"]/i);
    if (currencyMatch?.[1]) {
      currency = currencyMatch[1];
    }

    if (/Shopify\.analytics|webPixelsManagerAPI|trekkie/i.test(code)) {
      isShopifyDetected = true;
      hasShopifyWebPixel = true;
    }

    if (
      scriptId === 'web-pixels-manager-setup' ||
      /webPixelsConfigList\s*:|initData/i.test(code)
    ) {
      isShopifyDetected = true;
      hasShopifyWebPixel = true;

      // Extract JSON array of pixel configs if embedded inside web-pixels-manager-setup
      const configListMatch = code.match(/webPixelsConfigList\s*:\s*(\[[\s\S]*?\])\s*[,}]/);
      if (configListMatch?.[1]) {
        const parseWebPixelsJson = (rawArray: string): unknown => {
          try {
            return JSON.parse(rawArray);
          } catch {
            // Shopify's inline JS object literal often omits quotes on keys like id: or configuration:
            const jsonLike = rawArray.replace(
              /"(?:\\.|[^"\\])*"|([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g,
              (full, prefix: string | undefined, key: string | undefined) =>
                prefix !== undefined && key !== undefined
                  ? `${prefix}"${key}":`
                  : full
            );
            return JSON.parse(jsonLike);
          }
        };

        try {
          const parsed = parseWebPixelsJson(configListMatch[1]);
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              if (!entry || typeof entry !== 'object') continue;
              const obj = entry as Record<string, unknown>;
              const name = String(obj.id ?? obj.name ?? 'shopify-pixel');
              const cfgText =
                typeof obj.configuration === 'string' ? obj.configuration : '';
              let cfgObj: Record<string, unknown> = obj;
              if (cfgText) {
                try {
                  const inner = JSON.parse(cfgText) as unknown;
                  if (inner && typeof inner === 'object') {
                    cfgObj = inner as Record<string, unknown>;
                  }
                } catch {
                  // Ignore malformed configuration JSON
                }
              }
              const mapped = tryMapWebPixelApp(name, cfgObj);
              if (mapped) {
                webPixels.push(mapped);
              }
            }
          }
        } catch {
          // Ignore non-JSON script literals cleanly
        }
      }
    }
  });

  // Detect Shopify storefront password lock page
  const hasPasswordForm =
    $('form[action*="/password"]').length > 0 &&
    $('input[type="password"][name="password"]').length > 0;
  const isPasswordProtected =
    hasPasswordForm ||
    (isShopifyDetected &&
      /opening\s+soon|enter\s+using\s+password|store\s+is\s+currently\s+unavailable/i.test(
        $('body').text()
      ));

  return {
    isShopifyDetected,
    shopDomain,
    themeName,
    currency,
    isPasswordProtected,
    liquidTemplatesDetected,
    hasShopifyWebPixel,
    webPixels,
  };
}
