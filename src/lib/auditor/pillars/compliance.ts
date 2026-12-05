import type { CheerioAPI } from 'cheerio';

import type { ConsentExtractionResult } from '@/lib/auditor/extractors/consent';
import { createAuditCheck } from '@/lib/auditor/scoring';
import type { AuditCheck, FixSnippet } from '@/lib/types/audit';

interface AnchorLinkInfo {
  href: string;
  text: string;
  isClickable: boolean;
}

function collectAnchors($: CheerioAPI): AnchorLinkInfo[] {
  const anchors: AnchorLinkInfo[] = [];
  $('a').each((_idx, el) => {
    const rawHref = ($(el).attr('href') ?? '').trim();
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const lowerHref = rawHref.toLowerCase();
    const isClickable =
      rawHref !== '' &&
      lowerHref !== '#' &&
      !lowerHref.startsWith('javascript:');
    anchors.push({ href: rawHref, text, isClickable });
  });
  return anchors;
}

function extractVisibleText($: CheerioAPI): string {
  const cloned = $.root().clone();
  cloned.find('head, script, style, noscript, template').remove();
  return cloned.text().replace(/\s+/g, ' ').trim();
}

function evaluateLegalLinkCheck(params: {
  id: string;
  title: string;
  maxPoints: number;
  anchors: AnchorLinkInfo[];
  visibleText: string;
  hrefPattern: RegExp;
  textPattern: RegExp;
  passSummary: string;
  warnSummary: string;
  failSummary: string;
  remediation: string;
  fixSnippet: FixSnippet;
}): AuditCheck {
  const matchingClickable = params.anchors.filter(
    (a) =>
      a.isClickable &&
      (params.hrefPattern.test(a.href) || params.textPattern.test(a.text))
  );

  if (matchingClickable.length > 0) {
    return createAuditCheck({
      id: params.id,
      category: 'compliance',
      title: params.title,
      status: 'pass',
      maxPoints: params.maxPoints,
      summary: params.passSummary,
      evidence: matchingClickable
        .slice(0, 3)
        .map((a) => `<a href="${a.href}">${a.text || a.href}</a>`),
      remediation: 'Keep legal policy links visible in the footer and accessible without login.',
    });
  }

  const unlinkedAnchors = params.anchors.filter(
    (a) => !a.isClickable && params.textPattern.test(a.text)
  );
  if (unlinkedAnchors.length > 0 || params.textPattern.test(params.visibleText)) {
    return createAuditCheck({
      id: params.id,
      category: 'compliance',
      title: params.title,
      status: 'warn',
      maxPoints: params.maxPoints,
      summary: params.warnSummary,
      evidence:
        unlinkedAnchors.length > 0
          ? unlinkedAnchors.map(
              (a) => `Non-clickable anchor "${a.text}" (href="${a.href || 'empty'}")`
            )
          : ['Policy keyword found in body text without a clickable <a href> destination.'],
      remediation: params.remediation,
      fixSnippet: params.fixSnippet,
    });
  }

  return createAuditCheck({
    id: params.id,
    category: 'compliance',
    title: params.title,
    status: 'fail',
    maxPoints: params.maxPoints,
    summary: params.failSummary,
    evidence: ['No matching footer or policy link detected.'],
    remediation: params.remediation,
    fixSnippet: params.fixSnippet,
  });
}

const SEVERE_PROHIBITED_CLAIM_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  {
    label: 'Guaranteed medical cure claim',
    regex: /\b(?:100%\s*guaranteed\s*(?:cure|results|weight\s*loss)|miracle\s*cure|cures?\s+(?:cancer|diabetes|arthritis|depression|eczema|acne)\b|overnight\s*(?:weight\s*loss|fat\s*burn))/i,
  },
  {
    label: 'Unrealistic income / financial guarantee',
    regex: /\b(?:get\s*rich\s*quick|guaranteed\s*(?:passive\s*income|profits?|returns?)|make\s*\$\d[\d,]*\s*(?:per|a)\s*(?:day|week)\s*guaranteed|zero\s*risk\s*guaranteed)\b/i,
  },
  {
    label: 'Deceptive unverified endorsement trigger',
    regex: /\b(?:doctors?\s*hate\s*this|banned\s*by\s*(?:big\s*pharma|the\s*government)|elon\s*musk\s*endorses)\b/i,
  },
];

const BORDERLINE_CLAIM_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  {
    label: 'Aggressive fake-scarcity urgency phrase',
    regex: /\b(?:only\s*[12]\s*left\s*in\s*stock|act\s*now\s*before\s*(?:it'?s?\s*gone|taken\s*down)|offer\s*expires\s*in\s*\d+\s*minutes?)\b/i,
  },
  {
    label: 'Absolute performance claim',
    regex: /\b(?:100%\s*(?:risk[- ]free\s*cure|proven\s*to\s*work\s*for\s*everyone)|instant\s*results\s*guaranteed)\b/i,
  },
  {
    label: 'Meta Personal Attributes framing (2nd-person health/debt/status)',
    regex: /\b(?:are\s+you\s+(?:struggling\s+with|suffering\s+from|tired\s+of\s+your\s+(?:acne|weight|debt|hair\s*loss|back\s*pain))|do\s+you\s+suffer\s+from\s+(?:diabetes|depression|debt|hair\s*loss))\b/i,
  },
];

export interface ComplianceEvaluationContext {
  hasTrackingPixels: boolean;
  consent: ConsentExtractionResult;
  isPasswordProtected: boolean;
}

export function evaluateCompliancePillar(
  $: CheerioAPI,
  contextOrHasPixels: boolean | ComplianceEvaluationContext
): AuditCheck[] {
  const ctx: ComplianceEvaluationContext =
    typeof contextOrHasPixels === 'boolean'
      ? {
          hasTrackingPixels: contextOrHasPixels,
          consent: {
            hasConsentModeDefault: false,
            hasV2Params: false,
            defaultsToDenied: false,
            consentBeforeTags: false,
            hasShopifyCustomerPrivacy: false,
            detectedCmps: [],
            hasCookieBannerDom: false,
            signals: [],
          },
          isPasswordProtected: false,
        }
      : contextOrHasPixels;

  const anchors = collectAnchors($);
  const visibleText = extractVisibleText($);

  // 1. Privacy Policy (22 pts)
  const privacyCheck = evaluateLegalLinkCheck({
    id: 'compliance.privacy_policy',
    title: 'Privacy Policy Link Present',
    maxPoints: 22,
    anchors,
    visibleText,
    hrefPattern: /privacy(?:[-_]?policy)?|\/policies\/privacy|datenschutz/i,
    textPattern: /\b(?:privacy\s*policy|privacy\s*notice|your\s*privacy\s*choices|datenschutz)\b/i,
    passSummary: 'Clickable Privacy Policy link found for ad-platform compliance.',
    warnSummary: 'Privacy policy is mentioned in text or empty "#" link, but lacks a real URL.',
    failSummary: 'No Privacy Policy link found; Meta & Google Ads routinely reject pages without one.',
    remediation:
      'Add a clickable <a href="/policies/privacy-policy">Privacy Policy</a> link in your global footer.',
    fixSnippet: {
      label: 'Global Footer Policy Links',
      language: 'html',
      code: `<footer aria-label="Legal & Store Policies">\n  <a href="/policies/privacy-policy">Privacy Policy</a>\n  <a href="/policies/terms-of-service">Terms of Service</a>\n  <a href="/policies/refund-policy">Refund &amp; Shipping Policy</a>\n  <a href="/pages/contact">Contact Us</a>\n</footer>`,
    },
  });

  // 2. Terms of Service (16 pts)
  const termsCheck = evaluateLegalLinkCheck({
    id: 'compliance.terms_of_service',
    title: 'Terms of Service Link Present',
    maxPoints: 16,
    anchors,
    visibleText,
    hrefPattern: /terms(?:[-_]?of[-_]?(?:service|use))?|\/policies\/terms|\btos\b|\bagb\b/i,
    textPattern: /\b(?:terms\s*(?:of\s*service|of\s*use|&\s*conditions|and\s*conditions))\b/i,
    passSummary: 'Clickable Terms of Service / Conditions link verified.',
    warnSummary: 'Terms text found without a valid clickable destination URL.',
    failSummary: 'No Terms of Service link detected on the landing page.',
    remediation:
      'Link your Terms of Service page (e.g. /policies/terms-of-service) visibly in the footer.',
    fixSnippet: {
      label: 'Terms of Service Footer Link',
      language: 'html',
      code: `<a href="/policies/terms-of-service">Terms of Service</a>`,
    },
  });

  // 3. Refund / Shipping / Cancellation Policy (16 pts)
  const refundCheck = evaluateLegalLinkCheck({
    id: 'compliance.refund_shipping_policy',
    title: 'Refund, Return & Shipping Disclosure',
    maxPoints: 16,
    anchors,
    visibleText,
    hrefPattern: /(?:refund|return|shipping|cancellation)[-_]?policy|\/policies\/(?:refund|shipping)/i,
    textPattern: /\b(?:refund\s*policy|return\s*policy|shipping\s*policy|cancellation\s*policy|returns?\s*&\s*refunds?)\b/i,
    passSummary: 'Clickable Refund / Return / Shipping policy link found (Google Merchant & Meta compliant).',
    warnSummary: 'Refund or shipping terms mentioned in text without a dedicated clickable policy URL.',
    failSummary: 'Missing Refund, Return, or Shipping policy link required for commercial/Shopify ads.',
    remediation:
      'Publish and link your Refund & Shipping policy (e.g. /policies/refund-policy) in the footer.',
    fixSnippet: {
      label: 'Refund & Shipping Footer Links',
      language: 'html',
      code: `<a href="/policies/refund-policy">Refund Policy</a>\n<a href="/policies/shipping-policy">Shipping Policy</a>`,
    },
  });

  // 4. Verifiable Contact & Business Identity (16 pts)
  const contactAnchors = anchors.filter(
    (a) =>
      a.isClickable &&
      (/\/contact|contact[-_]?us|support|impressum/i.test(a.href) ||
        /^mailto:/i.test(a.href) ||
        /^tel:/i.test(a.href) ||
        /\b(?:contact\s*us|impressum)\b/i.test(a.text))
  );
  const hasFooterAddressOrEmail =
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(visibleText) ||
    /\b(?:contact\s*us|customer\s*support)\b/i.test(visibleText);

  const contactCheck = (() => {
    if (contactAnchors.length > 0) {
      return createAuditCheck({
        id: 'compliance.contact_identity',
        category: 'compliance',
        title: 'Verifiable Contact & Business Identity',
        status: 'pass',
        maxPoints: 16,
        summary: 'Clickable contact link, support email, or phone number detected.',
        evidence: contactAnchors
          .slice(0, 3)
          .map((a) => `<a href="${a.href}">${a.text || a.href}</a>`),
        remediation: 'Keep physical business address, domain email, and contact link aligned with Google Merchant Center.',
      });
    }

    if (hasFooterAddressOrEmail) {
      return createAuditCheck({
        id: 'compliance.contact_identity',
        category: 'compliance',
        title: 'Verifiable Contact & Business Identity',
        status: 'warn',
        maxPoints: 16,
        summary: 'Contact info appears in plain text without a clickable contact/mailto/tel link.',
        evidence: ['Plain-text email or contact phrase found without clickable <a> link.'],
        remediation:
          'Add a clickable Contact page link and mailto:/tel: anchor in the page footer.',
        fixSnippet: {
          label: 'Google Merchant Center Trust Footer',
          language: 'html',
          code: `<p>Your Brand LLC · 123 Commerce St, Austin, TX · <a href="mailto:support@yourdomain.com">support@yourdomain.com</a> · <a href="/pages/contact">Contact Us</a></p>`,
        },
      });
    }

    return createAuditCheck({
      id: 'compliance.contact_identity',
      category: 'compliance',
      title: 'Verifiable Contact & Business Identity',
      status: 'fail',
      maxPoints: 16,
      summary: 'No Contact Us link, support email, or phone link detected (high GMC Misrepresentation risk).',
      evidence: ['No /contact, mailto:, or tel: links found.'],
      remediation:
        'Add a dedicated Contact page link, physical business address, and domain support email.',
      fixSnippet: {
        label: 'Google Merchant Center Trust Footer',
        language: 'html',
        code: `<p>Your Brand LLC · 123 Commerce St, Austin, TX · <a href="mailto:support@yourdomain.com">support@yourdomain.com</a> · <a href="/pages/contact">Contact Us</a></p>`,
      },
    });
  })();

  // 5. Prohibited Claims, Meta Personal Attributes & Storefront Lock (18 pts)
  const severeMatches: string[] = [];
  if (ctx.isPasswordProtected) {
    severeMatches.push('Storefront password gate detected (form[action="/password"]) — ads will be rejected');
  }
  for (const rule of SEVERE_PROHIBITED_CLAIM_PATTERNS) {
    const match = visibleText.match(rule.regex);
    if (match?.[0]) {
      severeMatches.push(`${rule.label}: "${match[0]}"`);
    }
  }

  const borderlineMatches: string[] = [];
  for (const rule of BORDERLINE_CLAIM_PATTERNS) {
    const match = visibleText.match(rule.regex);
    if (match?.[0]) {
      borderlineMatches.push(`${rule.label}: "${match[0]}"`);
    }
  }

  const claimsCheck = (() => {
    if (severeMatches.length > 0 || borderlineMatches.length >= 2) {
      return createAuditCheck({
        id: 'compliance.no_prohibited_claims',
        category: 'compliance',
        title: 'No Prohibited Claims or Storefront Locks',
        status: 'fail',
        maxPoints: 18,
        summary: ctx.isPasswordProtected
          ? 'Storefront is behind a password gate or contains prohibited medical/income claims.'
          : 'Detected high-risk medical, income, or deceptive copy triggers likely to cause ad rejection.',
        evidence: [...severeMatches, ...borderlineMatches],
        remediation:
          'Disable any storefront password gate before launching ads and rephrase exaggerated claims into verifiable benefit copy.',
      });
    }

    if (borderlineMatches.length === 1) {
      return createAuditCheck({
        id: 'compliance.no_prohibited_claims',
        category: 'compliance',
        title: 'No Prohibited Claims or Storefront Locks',
        status: 'warn',
        maxPoints: 18,
        summary: 'Found borderline urgency or Meta Personal Attributes framing ("Are you struggling with...").',
        evidence: borderlineMatches,
        remediation:
          'Replace second-person personal attribute questions with neutral product-benefit headlines.',
      });
    }

    return createAuditCheck({
      id: 'compliance.no_prohibited_claims',
      category: 'compliance',
      title: 'No Prohibited Claims or Storefront Locks',
      status: 'pass',
      maxPoints: 18,
      summary: 'No prohibited medical, income-guarantee, personal-attribute, or password-lock issues found.',
      evidence: ['Copy & access scan clean across Meta & Google Ads policy heuristics.'],
      remediation: 'Continue aligning landing page headlines with ad creative claims.',
    });
  })();

  // 6. Consent Mode v2 & Cookie Disclosure (12 pts)
  const consentV2Snippet: FixSnippet = {
    label: 'Google Consent Mode v2 Default (Place Before GTM/gtag)',
    language: 'html',
    code: `<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('consent', 'default', {\n    ad_storage: 'denied',\n    analytics_storage: 'denied',\n    ad_user_data: 'denied',\n    ad_personalization: 'denied',\n    wait_for_update: 500\n  });\n</script>`,
  };

  const hasPrivacyLink = privacyCheck.status === 'pass';
  const hasAnyConsentSignal =
    ctx.consent.hasConsentModeDefault ||
    ctx.consent.hasShopifyCustomerPrivacy ||
    ctx.consent.detectedCmps.length > 0 ||
    ctx.consent.hasCookieBannerDom;

  // Also preserve legacy rawHtml signal check if caller passed boolean directly without consent extractor
  const rawHtml = $.html();
  const legacyConsentMatch =
    typeof contextOrHasPixels === 'boolean' &&
    (/gtag\(\s*['"]consent['"]\s*,\s*['"]default['"]/i.test(rawHtml) ||
      /Shopify\.customerPrivacy/i.test(rawHtml) ||
      /(?:onetrust|optanon|cookiebot|cookieyes|termly|iubenda|pandectes|complianz)/i.test(
        rawHtml
      ) ||
      $('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]').length > 0);

  const consentCheck = (() => {
    if (legacyConsentMatch) {
      return createAuditCheck({
        id: 'compliance.consent_disclosure',
        category: 'compliance',
        title: 'Consent Mode v2 & Cookie Disclosure',
        status: 'pass',
        maxPoints: 12,
        summary: 'Consent banner, CMP, or Google Consent Mode signal detected.',
        evidence: ['Consent / privacy signal detected in document.'],
        remediation: 'Ensure Consent Mode v2 includes ad_user_data and ad_personalization.',
      });
    }

    if (
      (ctx.consent.hasConsentModeDefault &&
        ctx.consent.hasV2Params &&
        ctx.consent.consentBeforeTags) ||
      ctx.consent.hasShopifyCustomerPrivacy ||
      ctx.consent.detectedCmps.length > 0 ||
      (!ctx.hasTrackingPixels && hasPrivacyLink)
    ) {
      return createAuditCheck({
        id: 'compliance.consent_disclosure',
        category: 'compliance',
        title: 'Consent Mode v2 & Cookie Disclosure',
        status: 'pass',
        maxPoints: 12,
        summary: hasAnyConsentSignal
          ? 'Consent Mode v2, Shopify Customer Privacy, or CMP integration detected.'
          : 'No tracking pixels fired and Privacy Policy link is present.',
        evidence:
          ctx.consent.signals.length > 0
            ? ctx.consent.signals
            : ['Zero ad/analytics pixels detected alongside valid Privacy Policy.'],
        remediation: 'Verify EEA/UK consent defaults in GTM Preview (gcs / gcd parameters).',
      });
    }

    if (ctx.consent.hasConsentModeDefault && (!ctx.consent.hasV2Params || !ctx.consent.consentBeforeTags)) {
      return createAuditCheck({
        id: 'compliance.consent_disclosure',
        category: 'compliance',
        title: 'Consent Mode v2 & Cookie Disclosure',
        status: 'warn',
        maxPoints: 12,
        summary: !ctx.consent.consentBeforeTags
          ? "gtag('consent', 'default') appears AFTER gtag('config') or GTM initialization."
          : 'Consent Mode v1 detected, but v2 parameters (ad_user_data, ad_personalization) are missing.',
        evidence: ctx.consent.signals,
        remediation:
          'Move Consent Mode v2 default snippet above GTM/gtag and include ad_user_data and ad_personalization.',
        fixSnippet: consentV2Snippet,
      });
    }

    if (ctx.hasTrackingPixels && (hasAnyConsentSignal || hasPrivacyLink)) {
      return createAuditCheck({
        id: 'compliance.consent_disclosure',
        category: 'compliance',
        title: 'Consent Mode v2 & Cookie Disclosure',
        status: 'warn',
        maxPoints: 12,
        summary: 'Tracking pixels fire with a Privacy Policy, but Google Consent Mode v2 / CMP signals are incomplete.',
        evidence:
          ctx.consent.signals.length > 0
            ? ctx.consent.signals
            : ['Pixels present without Consent Mode v2 or CMP banner markup.'],
        remediation:
          'Configure Google Consent Mode v2 defaults before GTM/gtag and connect a CMP.',
        fixSnippet: consentV2Snippet,
      });
    }

    return createAuditCheck({
      id: 'compliance.consent_disclosure',
      category: 'compliance',
      title: 'Consent Mode v2 & Cookie Disclosure',
      status: 'fail',
      maxPoints: 12,
      summary: 'Tracking pixels fire without a Privacy Policy or cookie consent disclosure.',
      evidence: ['Missing both Privacy Policy link and CMP / Consent Mode v2 setup.'],
      remediation:
        'Implement a cookie consent banner with Consent Mode v2 and link a valid Privacy Policy.',
      fixSnippet: consentV2Snippet,
    });
  })();

  return [
    privacyCheck,
    termsCheck,
    refundCheck,
    contactCheck,
    claimsCheck,
    consentCheck,
  ];
}
