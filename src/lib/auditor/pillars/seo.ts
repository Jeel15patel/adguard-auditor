import type { CheerioAPI } from 'cheerio';

import type { StructuredDataExtractionResult } from '@/lib/auditor/extractors/structured-data';
import { createAuditCheck } from '@/lib/auditor/scoring';
import type {
  AuditCheck,
  RobotsTxtSummary,
  SecurityHeadersSummary,
} from '@/lib/types/audit';

export interface SeoEvaluationContext {
  structured?: StructuredDataExtractionResult;
  isShopifyDetected?: boolean;
  securityHeaders?: SecurityHeadersSummary;
  robotsTxt?: RobotsTxtSummary;
}

export function evaluateSeoPillar(
  $: CheerioAPI,
  ctx: SeoEvaluationContext = {}
): AuditCheck[] {
  // 1. Mobile Viewport Meta (16 pts)
  const viewportEl = $('meta[name="viewport" i]').first();
  const viewportContent = (viewportEl.attr('content') ?? '').trim();
  const viewportCheck = (() => {
    if (!viewportContent) {
      return createAuditCheck({
        id: 'seo.viewport_meta',
        category: 'seo',
        title: 'Mobile Viewport Meta Tag',
        status: 'fail',
        maxPoints: 16,
        summary: 'Missing <meta name="viewport"> tag; mobile ad traffic will render zoomed out.',
        evidence: ['No <meta name="viewport"> element found in <head>.'],
        remediation:
          'Add <meta name="viewport" content="width=device-width, initial-scale=1"> inside <head>.',
        fixSnippet: {
          label: 'Responsive Viewport Meta',
          language: 'html',
          code: `<meta name="viewport" content="width=device-width, initial-scale=1" />`,
        },
      });
    }

    const hasDeviceWidth = /width\s*=\s*device-width/i.test(viewportContent);
    const locksZoom =
      /user-scalable\s*=\s*(?:no|0)/i.test(viewportContent) ||
      /maximum-scale\s*=\s*1(?:\.0+)?(?![.\d])/i.test(viewportContent);

    if (hasDeviceWidth && !locksZoom) {
      return createAuditCheck({
        id: 'seo.viewport_meta',
        category: 'seo',
        title: 'Mobile Viewport Meta Tag',
        status: 'pass',
        maxPoints: 16,
        summary: 'Responsive viewport meta configured cleanly without blocking pinch-to-zoom.',
        evidence: [`content="${viewportContent}"`],
        remediation: 'No viewport changes required.',
      });
    }

    return createAuditCheck({
      id: 'seo.viewport_meta',
      category: 'seo',
      title: 'Mobile Viewport Meta Tag',
      status: 'warn',
      maxPoints: 16,
      summary: locksZoom
        ? 'Viewport disables user zoom (user-scalable=no / maximum-scale=1), hurting accessibility.'
        : 'Viewport meta is missing width=device-width.',
      evidence: [`content="${viewportContent}"`],
      remediation:
        'Use <meta name="viewport" content="width=device-width, initial-scale=1"> without zoom restrictions.',
      fixSnippet: {
        label: 'Responsive Viewport Meta',
        language: 'html',
        code: `<meta name="viewport" content="width=device-width, initial-scale=1" />`,
      },
    });
  })();

  // 2. Title Tag (14 pts)
  const titleText = $('head title').first().text().replace(/\s+/g, ' ').trim();
  const titleCheck = (() => {
    if (!titleText) {
      return createAuditCheck({
        id: 'seo.title_tag',
        category: 'seo',
        title: 'Document Title Tag',
        status: 'fail',
        maxPoints: 14,
        summary: 'Missing or empty <title> tag.',
        evidence: ['<title> is absent or empty.'],
        remediation: 'Add a concise, descriptive <title> (10–70 characters) inside <head>.',
      });
    }

    if (titleText.length >= 10 && titleText.length <= 70) {
      return createAuditCheck({
        id: 'seo.title_tag',
        category: 'seo',
        title: 'Document Title Tag',
        status: 'pass',
        maxPoints: 14,
        summary: `Document title length is optimal (${titleText.length} chars).`,
        evidence: [`"${titleText}" (${titleText.length} chars)`],
        remediation: 'Keep primary offer keywords near the front of the title.',
      });
    }

    return createAuditCheck({
      id: 'seo.title_tag',
      category: 'seo',
      title: 'Document Title Tag',
      status: 'warn',
      maxPoints: 14,
      summary: `Title is ${titleText.length} characters (recommended 10–70 characters).`,
      evidence: [`"${titleText}" (${titleText.length} chars)`],
      remediation: 'Adjust <title> length to 10–70 characters for clean SERP & tab display.',
    });
  })();

  // 3. Meta Description (14 pts)
  const metaDescription = (
    $('meta[name="description" i]').first().attr('content') ?? ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const descriptionCheck = (() => {
    if (!metaDescription) {
      return createAuditCheck({
        id: 'seo.meta_description',
        category: 'seo',
        title: 'Meta Description',
        status: 'fail',
        maxPoints: 14,
        summary: 'Missing <meta name="description"> tag.',
        evidence: ['No meta description found in <head>.'],
        remediation:
          'Add a 50–160 character <meta name="description" content="..."> summarizing the offer.',
      });
    }

    if (metaDescription.length >= 50 && metaDescription.length <= 160) {
      return createAuditCheck({
        id: 'seo.meta_description',
        category: 'seo',
        title: 'Meta Description',
        status: 'pass',
        maxPoints: 14,
        summary: `Meta description length is optimal (${metaDescription.length} chars).`,
        evidence: [`"${metaDescription}"`],
        remediation: 'No action needed.',
      });
    }

    return createAuditCheck({
      id: 'seo.meta_description',
      category: 'seo',
      title: 'Meta Description',
      status: 'warn',
      maxPoints: 14,
      summary: `Meta description is ${metaDescription.length} characters (recommended 50–160).`,
      evidence: [`"${metaDescription}"`],
      remediation: 'Refine meta description to 50–160 characters to avoid truncation.',
    });
  })();

  // 4. Heading Hierarchy (12 pts)
  const h1Texts: string[] = [];
  $('h1').each((_idx, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text) {
      h1Texts.push(text);
    }
  });

  const headingCheck = (() => {
    if (h1Texts.length === 1) {
      return createAuditCheck({
        id: 'seo.heading_hierarchy',
        category: 'seo',
        title: 'Primary H1 Heading Structure',
        status: 'pass',
        maxPoints: 12,
        summary: 'Single clear non-empty <h1> headline detected.',
        evidence: [`<h1>${h1Texts[0]}</h1>`],
        remediation: 'Ensure the H1 headline aligns closely with your ad creative hook.',
      });
    }

    if (h1Texts.length > 1) {
      return createAuditCheck({
        id: 'seo.heading_hierarchy',
        category: 'seo',
        title: 'Primary H1 Heading Structure',
        status: 'warn',
        maxPoints: 12,
        summary: `Found ${h1Texts.length} <h1> elements; prefer one primary H1 per landing page.`,
        evidence: h1Texts.slice(0, 3).map((t) => `<h1>${t}</h1>`),
        remediation: 'Demote secondary section titles from <h1> to <h2>.',
      });
    }

    return createAuditCheck({
      id: 'seo.heading_hierarchy',
      category: 'seo',
      title: 'Primary H1 Heading Structure',
      status: 'fail',
      maxPoints: 12,
      summary: 'No non-empty <h1> heading found on the page.',
      evidence: ['0 non-empty <h1> tags detected.'],
      remediation: 'Add a clear <h1> value proposition headline above the fold.',
    });
  })();

  // 5. Canonical URL & UTM Pollution Check (12 pts)
  const canonicalHref =
    ctx.structured?.canonicalHref ??
    ($('link[rel="canonical" i]').first().attr('href') ?? '').trim();
  const hasUtmPollution =
    ctx.structured?.hasCanonicalUtmPollution ??
    (canonicalHref !== '' &&
      /[?&](?:utm_(?:source|medium|campaign|term|content)|fbclid|gclid|ttclid)=/i.test(
        canonicalHref
      ));

  const canonicalCheck = (() => {
    if (!canonicalHref) {
      return createAuditCheck({
        id: 'seo.canonical_url',
        category: 'seo',
        title: 'Canonical Link & UTM Hygiene',
        status: 'fail',
        maxPoints: 12,
        summary: 'Missing <link rel="canonical"> tag (UTM ad parameters can cause duplicate indexing).',
        evidence: ['No canonical link element found.'],
        remediation:
          'Add <link rel="canonical" href="https://yourdomain.com/page"> without UTM query parameters.',
      });
    }

    if (hasUtmPollution) {
      return createAuditCheck({
        id: 'seo.canonical_url',
        category: 'seo',
        title: 'Canonical Link & UTM Hygiene',
        status: 'warn',
        maxPoints: 12,
        summary: 'Canonical URL contains UTM or ad click-ID query parameters (fbclid/gclid/utm_*).',
        evidence: [`href="${canonicalHref}"`],
        remediation: 'Strip utm_*, fbclid, gclid, and ttclid query strings from rel="canonical".',
      });
    }

    if (/^https?:\/\/\S+/i.test(canonicalHref)) {
      return createAuditCheck({
        id: 'seo.canonical_url',
        category: 'seo',
        title: 'Canonical Link & UTM Hygiene',
        status: 'pass',
        maxPoints: 12,
        summary: 'Clean absolute HTTP(S) canonical URL without ad-tracking parameter pollution.',
        evidence: [`href="${canonicalHref}"`],
        remediation: 'No canonical changes required.',
      });
    }

    return createAuditCheck({
      id: 'seo.canonical_url',
      category: 'seo',
      title: 'Canonical Link & UTM Hygiene',
      status: 'warn',
      maxPoints: 12,
      summary: 'Canonical URL is relative or malformed; use a full absolute https:// URL.',
      evidence: [`href="${canonicalHref}"`],
      remediation: 'Replace relative canonical href with a full https:// canonical URL.',
    });
  })();

  // 6. OpenGraph & Social Tags (14 pts)
  const ogTitle = ($('meta[property="og:title" i]').attr('content') ?? '').trim();
  const ogDesc = (
    $('meta[property="og:description" i]').attr('content') ?? ''
  ).trim();
  const ogImage = ($('meta[property="og:image" i]').attr('content') ?? '').trim();
  const hasValidOgImage =
    ogImage !== '' && (/^https?:\/\//i.test(ogImage) || ogImage.startsWith('/'));

  const presentOgTags = [
    ogTitle ? `og:title="${ogTitle}"` : null,
    ogDesc ? `og:description="${ogDesc}"` : null,
    hasValidOgImage ? `og:image="${ogImage}"` : null,
  ].filter((item): item is string => item !== null);

  const ogSnippet = {
    label: 'OpenGraph & Social Share Meta Tags',
    language: 'html' as const,
    code: `<meta property="og:title" content="${ogTitle || titleText || 'Your Product Title'}" />\n<meta property="og:description" content="${ogDesc || metaDescription || 'Clear offer summary for social & Meta previews.'}" />\n<meta property="og:image" content="${ogImage || 'https://yourdomain.com/og-preview-1200x630.jpg'}" />\n<meta name="twitter:card" content="summary_large_image" />`,
  };

  const ogCheck = (() => {
    if (presentOgTags.length === 3) {
      return createAuditCheck({
        id: 'seo.opengraph_tags',
        category: 'seo',
        title: 'OpenGraph Social Preview Metadata',
        status: 'pass',
        maxPoints: 14,
        summary: 'All core OpenGraph tags (og:title, og:description, og:image) are populated.',
        evidence: presentOgTags,
        remediation: 'Keep og:image at 1200×630px for crisp social & Meta previews.',
      });
    }

    if (presentOgTags.length > 0) {
      const missing = [
        !ogTitle ? 'og:title' : null,
        !ogDesc ? 'og:description' : null,
        !hasValidOgImage ? 'og:image' : null,
      ].filter((item): item is string => item !== null);
      return createAuditCheck({
        id: 'seo.opengraph_tags',
        category: 'seo',
        title: 'OpenGraph Social Preview Metadata',
        status: 'warn',
        maxPoints: 14,
        summary: `Partial OpenGraph metadata (${presentOgTags.length}/3 tags present).`,
        evidence: [...presentOgTags, `Missing: ${missing.join(', ')}`],
        remediation: `Add the missing OpenGraph meta tag(s): ${missing.join(', ')}.`,
        fixSnippet: ogSnippet,
      });
    }

    return createAuditCheck({
      id: 'seo.opengraph_tags',
      category: 'seo',
      title: 'OpenGraph Social Preview Metadata',
      status: 'fail',
      maxPoints: 14,
      summary: 'No OpenGraph social preview tags found.',
      evidence: ['Missing og:title, og:description, and og:image.'],
      remediation:
        'Add og:title, og:description, and og:image meta tags so shared ad/social links preview cleanly.',
      fixSnippet: ogSnippet,
    });
  })();

  // 7. JSON-LD Structured Data & Merchant Center Parity (8 pts)
  const schemaTypes = ctx.structured?.structuredDataTypes ?? [];
  const productParity = ctx.structured?.productParity;
  const productJsonLdSnippet = {
    label: 'Google Merchant Center Product JSON-LD',
    language: 'json' as const,
    code: `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Product",\n  "name": "${titleText || 'Product Name'}",\n  "image": "${ogImage || 'https://yourdomain.com/product.jpg'}",\n  "offers": {\n    "@type": "Offer",\n    "price": "38.00",\n    "priceCurrency": "USD",\n    "availability": "https://schema.org/InStock"\n  }\n}\n</script>`,
  };

  const structuredDataCheck = (() => {
    if (productParity?.hasProductSchema) {
      if (productParity.missingFields.length === 0) {
        return createAuditCheck({
          id: 'seo.structured_data_parity',
          category: 'seo',
          title: 'JSON-LD Schema & Product Feed Parity',
          status: 'pass',
          maxPoints: 8,
          summary: 'Valid Product JSON-LD with price, currency, availability, and image detected.',
          evidence: [`Schema types: ${schemaTypes.join(', ')}`],
          remediation: 'Keep JSON-LD price and stock availability aligned with your Google Merchant Center feed.',
        });
      }

      return createAuditCheck({
        id: 'seo.structured_data_parity',
        category: 'seo',
        title: 'JSON-LD Schema & Product Feed Parity',
        status: 'warn',
        maxPoints: 8,
        summary: `Product JSON-LD found, but missing Merchant Center parity field(s): ${productParity.missingFields.join(', ')}.`,
        evidence: [`Schema types: ${schemaTypes.join(', ')}`, `Missing: ${productParity.missingFields.join(', ')}`],
        remediation: 'Populate complete Offer fields (price, priceCurrency, availability) in Product JSON-LD.',
        fixSnippet: productJsonLdSnippet,
      });
    }

    if (schemaTypes.length > 0) {
      return createAuditCheck({
        id: 'seo.structured_data_parity',
        category: 'seo',
        title: 'JSON-LD Schema & Product Feed Parity',
        status: ctx.isShopifyDetected ? 'warn' : 'pass',
        maxPoints: 8,
        summary: ctx.isShopifyDetected
          ? `Found ${schemaTypes.join(', ')} schema, but no Product/Offer JSON-LD for Merchant Center.`
          : `Valid JSON-LD structured data detected (${schemaTypes.join(', ')}).`,
        evidence: [`Schema types: ${schemaTypes.join(', ')}`],
        remediation: ctx.isShopifyDetected
          ? 'Include Product + Offer JSON-LD on Shopify product landing pages to prevent GMC feed mismatches.'
          : 'Structured data is active.',
        ...(ctx.isShopifyDetected ? { fixSnippet: productJsonLdSnippet } : {}),
      });
    }

    return createAuditCheck({
      id: 'seo.structured_data_parity',
      category: 'seo',
      title: 'JSON-LD Schema & Product Feed Parity',
      status: 'warn',
      maxPoints: 8,
      summary: 'No JSON-LD structured data detected on the page.',
      evidence: ['0 <script type="application/ld+json"> blocks found.'],
      remediation:
        'Add Organization/WebPage or Product JSON-LD so Google Ads & Search understand offer details.',
      fixSnippet: productJsonLdSnippet,
    });
  })();

  // 8. Indexability, X-Robots-Tag & robots.txt Ad Crawlers (10 pts)
  const robotsDirectives = $('meta[name="robots" i], meta[name="googlebot" i]')
    .map((_idx, el) => ($(el).attr('content') ?? '').toLowerCase())
    .get()
    .join(', ');
  const xRobotsTag = ctx.securityHeaders?.xRobotsTag?.toLowerCase() ?? '';
  const combinedRobots = [robotsDirectives, xRobotsTag].filter(Boolean).join('; ');
  const robotsBlocked =
    ctx.robotsTxt?.status === 'blocked_adsbot' ||
    ctx.robotsTxt?.status === 'blocked_facebook' ||
    ctx.robotsTxt?.status === 'blocked_all';

  const indexabilityCheck = (() => {
    if (/\bnoindex\b/i.test(combinedRobots) || robotsBlocked) {
      const evidence: string[] = [];
      if (robotsDirectives) evidence.push(`meta robots="${robotsDirectives}"`);
      if (xRobotsTag) evidence.push(`X-Robots-Tag: ${xRobotsTag}`);
      if (robotsBlocked && ctx.robotsTxt?.details) {
        evidence.push(ctx.robotsTxt.details);
      }
      return createAuditCheck({
        id: 'seo.indexability',
        category: 'seo',
        title: 'Indexability & Ad-Crawler Access',
        status: 'fail',
        maxPoints: 10,
        summary: robotsBlocked
          ? `robots.txt blocks ad/social crawlers (${ctx.robotsTxt?.status}).`
          : 'Page specifies "noindex" via meta robots or X-Robots-Tag header.',
        evidence,
        remediation:
          'Remove noindex directives and allow AdsBot-Google and facebookexternalhit in /robots.txt.',
      });
    }

    if (/\bnofollow\b/i.test(combinedRobots)) {
      return createAuditCheck({
        id: 'seo.indexability',
        category: 'seo',
        title: 'Indexability & Ad-Crawler Access',
        status: 'warn',
        maxPoints: 10,
        summary: 'Robots directive uses "nofollow", limiting outbound link crawling.',
        evidence: [`robots="${combinedRobots}"`],
        remediation: 'Switch robots directive to "index, follow" on production landing pages.',
      });
    }

    return createAuditCheck({
      id: 'seo.indexability',
      category: 'seo',
      title: 'Indexability & Ad-Crawler Access',
      status: 'pass',
      maxPoints: 10,
      summary: 'Page is indexable and permits AdsBot-Google / Meta crawlers.',
      evidence: [
        combinedRobots ? `Directives: ${combinedRobots}` : 'No blocking robots meta or X-Robots-Tag headers.',
        ...(ctx.robotsTxt?.details ? [ctx.robotsTxt.details] : []),
      ],
      remediation: 'Keep production ad pages crawlable for Google Ads & Meta AdsBot verification.',
    });
  })();

  return [
    viewportCheck,
    titleCheck,
    descriptionCheck,
    headingCheck,
    canonicalCheck,
    ogCheck,
    structuredDataCheck,
    indexabilityCheck,
  ];
}
