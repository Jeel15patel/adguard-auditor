import type { CheerioAPI } from 'cheerio';

export interface ConsentExtractionResult {
  hasConsentModeDefault: boolean;
  hasV2Params: boolean; // ad_user_data + ad_personalization
  defaultsToDenied: boolean;
  consentBeforeTags: boolean;
  hasShopifyCustomerPrivacy: boolean;
  detectedCmps: string[];
  hasCookieBannerDom: boolean;
  signals: string[];
}

const KNOWN_CMPS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  { name: 'OneTrust', regex: /\b(?:onetrust|optanon)\b/i },
  { name: 'Cookiebot', regex: /\bcookiebot\b/i },
  { name: 'CookieYes', regex: /\bcookieyes\b/i },
  { name: 'Termly', regex: /\btermly\.io\b/i },
  { name: 'Iubenda', regex: /\biubenda\b/i },
  { name: 'Pandectes', regex: /\bpandectes\b/i },
  { name: 'Consentmo', regex: /\bconsentmo\b/i },
  { name: 'Complianz', regex: /\bcomplianz\b/i },
  { name: 'Usercentrics', regex: /\busercentrics\b/i },
];

/**
 * Inspects Google Consent Mode v2 configuration, execution order relative
 * to gtag/GTM tags, Shopify Customer Privacy API, and CMP banners.
 */
export function extractConsentSignals($: CheerioAPI): ConsentExtractionResult {
  let hasConsentModeDefault = false;
  let hasV2Params = false;
  let defaultsToDenied = false;
  let consentScriptOrder = -1;
  let firstTagScriptOrder = -1;
  let hasShopifyCustomerPrivacy = false;
  const detectedCmps = new Set<string>();

  const scripts = $('script').toArray();
  scripts.forEach((el, index) => {
    const src = $(el).attr('src') ?? '';
    const code = $(el).html() ?? '';
    const combined = `${src}\n${code}`;

    for (const cmp of KNOWN_CMPS) {
      if (cmp.regex.test(combined)) {
        detectedCmps.add(cmp.name);
      }
    }

    if (/Shopify\.customerPrivacy/i.test(code)) {
      hasShopifyCustomerPrivacy = true;
    }

    const isTagLoad =
      /googletagmanager\.com\/(?:gtag\/js|gtm\.js)/i.test(src) ||
      /gtag\(\s*['"]config['"]/i.test(code) ||
      /['"]gtm\.start['"]/i.test(code);

    if (isTagLoad && firstTagScriptOrder === -1) {
      firstTagScriptOrder = index;
    }

    const consentMatch = code.match(
      /gtag\(\s*['"]consent['"]\s*,\s*['"]default['"]\s*,\s*(\{[\s\S]*?\})\s*\)/i
    );
    if (consentMatch?.[1]) {
      hasConsentModeDefault = true;
      if (consentScriptOrder === -1) {
        consentScriptOrder = index;
      } else {
        // Also check position inside the same inline <script>
      }

      const payload = consentMatch[1];
      if (
        /\bad_user_data\b/i.test(payload) &&
        /\bad_personalization\b/i.test(payload)
      ) {
        hasV2Params = true;
      }
      if (/['"]denied['"]/i.test(payload)) {
        defaultsToDenied = true;
      }

      // If gtag('config') is inside the exact same script, verify character offset
      const configPos = code.search(/gtag\(\s*['"]config['"]/i);
      const consentPos = code.search(/gtag\(\s*['"]consent['"]\s*,\s*['"]default['"]/i);
      if (configPos !== -1 && consentPos > configPos) {
        firstTagScriptOrder = Math.min(firstTagScriptOrder === -1 ? index : firstTagScriptOrder, index);
        consentScriptOrder = index + 1; // Ran after config inside same script
      }
    }
  });

  const consentBeforeTags =
    hasConsentModeDefault &&
    (firstTagScriptOrder === -1 || consentScriptOrder <= firstTagScriptOrder);

  const visibleBodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const hasCookieBannerDom =
    $(
      '[id*="cookie-banner" i], [id*="cookie-consent" i], [id*="consent-banner" i], [class*="cookie-banner" i], [class*="cookie-consent" i]'
    ).length > 0 ||
    /\b(?:cookie\s*(?:preferences|settings|consent)|accept\s*(?:all\s*)?cookies|manage\s*cookies)\b/i.test(
      visibleBodyText
    );

  const signals: string[] = [];
  if (hasConsentModeDefault) {
    signals.push(
      `Consent Mode default detected (${hasV2Params ? 'v2 params present' : 'missing v2 ad_user_data/ad_personalization'}; ${consentBeforeTags ? 'loads before tags' : 'WARNING: runs after gtag/GTM'})`
    );
  }
  if (hasShopifyCustomerPrivacy) {
    signals.push('Shopify Customer Privacy API detected');
  }
  if (detectedCmps.size > 0) {
    signals.push(`CMP detected: ${Array.from(detectedCmps).join(', ')}`);
  }
  if (hasCookieBannerDom) {
    signals.push('Cookie consent banner UI element detected');
  }

  return {
    hasConsentModeDefault,
    hasV2Params,
    defaultsToDenied,
    consentBeforeTags,
    hasShopifyCustomerPrivacy,
    detectedCmps: Array.from(detectedCmps),
    hasCookieBannerDom,
    signals,
  };
}
