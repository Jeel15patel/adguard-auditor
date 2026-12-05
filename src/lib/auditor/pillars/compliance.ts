import type { CheerioAPI } from 'cheerio';

import { createAuditCheck } from '@/lib/auditor/scoring';
import type { AuditCheck } from '@/lib/types/audit';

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
          ? unlinkedAnchors.map((a) => `Non-clickable anchor "${a.text}" (href="${a.href || 'empty'}")`)
          : ['Policy keyword found in body text without a clickable <a href> destination.'],
      remediation: params.remediation,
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
];

export function evaluateCompliancePillar(
  $: CheerioAPI,
  hasTrackingPixels: boolean
): AuditCheck[] {
  const anchors = collectAnchors($);
  const visibleText = extractVisibleText($);

  // 1. Privacy Policy (24 pts)
  const privacyCheck = evaluateLegalLinkCheck({
    id: 'compliance.privacy_policy',
    title: 'Privacy Policy Link Present',
    maxPoints: 24,
    anchors,
    visibleText,
    hrefPattern: /privacy(?:[-_]?policy)?|\/policies\/privacy/i,
    textPattern: /\b(?:privacy\s*policy|privacy\s*notice|your\s*privacy\s*choices)\b/i,
    passSummary: 'Clickable Privacy Policy link found for ad-platform compliance.',
    warnSummary: 'Privacy policy is mentioned in text or empty "#" link, but lacks a real URL.',
    failSummary: 'No Privacy Policy link found; Meta & Google Ads routinely reject pages without one.',
    remediation:
      'Add a clickable <a href="/policies/privacy-policy">Privacy Policy</a> link in your global footer.',
  });

  // 2. Terms of Service (18 pts)
  const termsCheck = evaluateLegalLinkCheck({
    id: 'compliance.terms_of_service',
    title: 'Terms of Service Link Present',
    maxPoints: 18,
    anchors,
    visibleText,
    hrefPattern: /terms(?:[-_]?of[-_]?(?:service|use))?|\/policies\/terms|\btos\b/i,
    textPattern: /\b(?:terms\s*(?:of\s*service|of\s*use|&\s*conditions|and\s*conditions))\b/i,
    passSummary: 'Clickable Terms of Service / Conditions link verified.',
    warnSummary: 'Terms text found without a valid clickable destination URL.',
    failSummary: 'No Terms of Service link detected on the landing page.',
    remediation:
      'Link your Terms of Service page (e.g. /policies/terms-of-service) visibly in the footer.',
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
  });

  // 4. Verifiable Contact & Business Identity (16 pts)
  const contactAnchors = anchors.filter(
    (a) =>
      a.isClickable &&
      (/\/contact|contact[-_]?us|support/i.test(a.href) ||
        /^mailto:/i.test(a.href) ||
        /^tel:/i.test(a.href) ||
        /\bcontact\s*us\b/i.test(a.text))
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
        remediation: 'Keep at least two verifiable contact channels (email + contact page or address).',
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
      });
    }

    return createAuditCheck({
      id: 'compliance.contact_identity',
      category: 'compliance',
      title: 'Verifiable Contact & Business Identity',
      status: 'fail',
      maxPoints: 16,
      summary: 'No Contact Us link, support email, or phone link detected.',
      evidence: ['No /contact, mailto:, or tel: links found.'],
      remediation:
        'Add a dedicated Contact page link and business support email to pass ad trust reviews.',
    });
  })();

  // 5. Prohibited & Risky Ad Claims Scanner (16 pts)
  const severeMatches: string[] = [];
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
        title: 'No Prohibited or Deceptive Ad Claims',
        status: 'fail',
        maxPoints: 16,
        summary: 'Detected high-risk medical, income, or deceptive urgency copy likely to trigger ad rejection.',
        evidence: [...severeMatches, ...borderlineMatches],
        remediation:
          'Rewrite exaggerated or guaranteed-outcome claims into verifiable, policy-compliant product benefits.',
      });
    }

    if (borderlineMatches.length === 1) {
      return createAuditCheck({
        id: 'compliance.no_prohibited_claims',
        category: 'compliance',
        title: 'No Prohibited or Deceptive Ad Claims',
        status: 'warn',
        maxPoints: 16,
        summary: 'Found borderline urgency/superlative copy that may trigger manual ad review.',
        evidence: borderlineMatches,
        remediation:
          'Soften absolute or countdown urgency phrasing unless backed by a real, verifiable promotion.',
      });
    }

    return createAuditCheck({
      id: 'compliance.no_prohibited_claims',
      category: 'compliance',
      title: 'No Prohibited or Deceptive Ad Claims',
      status: 'pass',
      maxPoints: 16,
      summary: 'No prohibited medical, income-guarantee, or deceptive scam phrases detected.',
      evidence: ['Copy scan clean across Meta & Google Ads policy heuristics.'],
      remediation: 'Continue reviewing ad copy alongside landing-page headlines for consistency.',
    });
  })();

  // 6. Consent Mode v2 & Cookie Disclosure (10 pts)
  const scriptBundleText = $('script')
    .map((_idx, el) => `${$(el).attr('src') ?? ''}\n${$(el).html() ?? ''}`)
    .get()
    .join('\n');

  const consentSignals: string[] = [];
  if (/gtag\(\s*['"]consent['"]\s*,\s*['"]default['"]/i.test(scriptBundleText)) {
    consentSignals.push("Google Consent Mode v2 (gtag('consent', 'default')) detected");
  }
  if (/Shopify\.customerPrivacy/i.test(scriptBundleText)) {
    consentSignals.push('Shopify Customer Privacy API detected');
  }
  if (
    /(?:onetrust|optanon|cookiebot|cookieyes|termly|iubenda|pandectes|complianz)/i.test(
      scriptBundleText
    )
  ) {
    consentSignals.push('Consent Management Platform (CMP) script detected');
  }
  if (
    $('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]').length > 0 ||
    /\b(?:cookie\s*(?:preferences|settings|consent|policy)|accept\s*(?:all\s*)?cookies)\b/i.test(
      visibleText
    )
  ) {
    consentSignals.push('Cookie consent banner / preferences control detected');
  }

  const hasPrivacyLink = privacyCheck.status === 'pass';

  const consentCheck = (() => {
    if (consentSignals.length > 0 || (!hasTrackingPixels && hasPrivacyLink)) {
      return createAuditCheck({
        id: 'compliance.consent_disclosure',
        category: 'compliance',
        title: 'Consent Mode v2 & Cookie Disclosure',
        status: 'pass',
        maxPoints: 10,
        summary:
          consentSignals.length > 0
            ? 'Consent banner, CMP, or Google Consent Mode v2 signal detected.'
            : 'No tracking pixels fired and Privacy Policy link is present.',
        evidence:
          consentSignals.length > 0
            ? consentSignals
            : ['Zero ad/analytics pixels detected alongside valid Privacy Policy.'],
        remediation: 'Ensure Consent Mode v2 defaults align with EEA/UK regional requirements.',
      });
    }

    if (hasTrackingPixels && hasPrivacyLink) {
      return createAuditCheck({
        id: 'compliance.consent_disclosure',
        category: 'compliance',
        title: 'Consent Mode v2 & Cookie Disclosure',
        status: 'warn',
        maxPoints: 10,
        summary: 'Tracking pixels fire with a Privacy Policy, but no CMP or Consent Mode v2 signal was found.',
        evidence: ['Pixels present without Consent Mode v2 or CMP banner markup.'],
        remediation:
          "Add Google Consent Mode v2 defaults (`gtag('consent', 'default', ...)`) or a Shopify/CMP cookie banner.",
      });
    }

    return createAuditCheck({
      id: 'compliance.consent_disclosure',
      category: 'compliance',
      title: 'Consent Mode v2 & Cookie Disclosure',
      status: 'fail',
      maxPoints: 10,
      summary: 'Tracking pixels fire without a Privacy Policy or cookie consent disclosure.',
      evidence: ['Missing both Privacy Policy link and CMP / Consent Mode v2 setup.'],
      remediation:
        'Implement a cookie consent banner with Consent Mode v2 and link a valid Privacy Policy.',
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
