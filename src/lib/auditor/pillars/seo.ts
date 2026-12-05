import type { CheerioAPI } from 'cheerio';

import { createAuditCheck } from '@/lib/auditor/scoring';
import type { AuditCheck } from '@/lib/types/audit';

export function evaluateSeoPillar($: CheerioAPI): AuditCheck[] {
  // 1. Mobile Viewport Meta (20 pts)
  const viewportEl = $('meta[name="viewport" i]').first();
  const viewportContent = (viewportEl.attr('content') ?? '').trim();
  const viewportCheck = (() => {
    if (!viewportContent) {
      return createAuditCheck({
        id: 'seo.viewport_meta',
        category: 'seo',
        title: 'Mobile Viewport Meta Tag',
        status: 'fail',
        maxPoints: 20,
        summary: 'Missing <meta name="viewport"> tag; mobile ad traffic will render zoomed out.',
        evidence: ['No <meta name="viewport"> element found in <head>.'],
        remediation:
          'Add <meta name="viewport" content="width=device-width, initial-scale=1"> inside <head>.',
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
        maxPoints: 20,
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
      maxPoints: 20,
      summary: locksZoom
        ? 'Viewport disables user zoom (user-scalable=no / maximum-scale=1), hurting accessibility.'
        : 'Viewport meta is missing width=device-width.',
      evidence: [`content="${viewportContent}"`],
      remediation:
        'Use <meta name="viewport" content="width=device-width, initial-scale=1"> without zoom restrictions.',
    });
  })();

  // 2. Title Tag (16 pts)
  const titleText = $('head title').first().text().replace(/\s+/g, ' ').trim();
  const titleCheck = (() => {
    if (!titleText) {
      return createAuditCheck({
        id: 'seo.title_tag',
        category: 'seo',
        title: 'Document Title Tag',
        status: 'fail',
        maxPoints: 16,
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
        maxPoints: 16,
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
      maxPoints: 16,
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

  // 4. Heading Hierarchy (14 pts)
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
        maxPoints: 14,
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
        maxPoints: 14,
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
      maxPoints: 14,
      summary: 'No non-empty <h1> heading found on the page.',
      evidence: ['0 non-empty <h1> tags detected.'],
      remediation: 'Add a clear <h1> value proposition headline above the fold.',
    });
  })();

  // 5. Canonical URL (12 pts)
  const canonicalHref = (
    $('link[rel="canonical" i]').first().attr('href') ?? ''
  ).trim();
  const canonicalCheck = (() => {
    if (!canonicalHref) {
      return createAuditCheck({
        id: 'seo.canonical_url',
        category: 'seo',
        title: 'Canonical Link Tag',
        status: 'fail',
        maxPoints: 12,
        summary: 'Missing <link rel="canonical"> tag (UTM ad parameters can cause duplicate indexing).',
        evidence: ['No canonical link element found.'],
        remediation:
          'Add <link rel="canonical" href="https://yourdomain.com/page"> without UTM query parameters.',
      });
    }

    if (/^https?:\/\/\S+/i.test(canonicalHref)) {
      return createAuditCheck({
        id: 'seo.canonical_url',
        category: 'seo',
        title: 'Canonical Link Tag',
        status: 'pass',
        maxPoints: 12,
        summary: 'Absolute HTTP(S) canonical URL is configured.',
        evidence: [`href="${canonicalHref}"`],
        remediation: 'Verify canonical URL excludes fbclid, gclid, and utm_* parameters.',
      });
    }

    return createAuditCheck({
      id: 'seo.canonical_url',
      category: 'seo',
      title: 'Canonical Link Tag',
      status: 'warn',
      maxPoints: 12,
      summary: 'Canonical URL is relative or malformed; use a full absolute https:// URL.',
      evidence: [`href="${canonicalHref}"`],
      remediation: 'Replace relative canonical href with a full https:// canonical URL.',
    });
  })();

  // 6. OpenGraph Tags (14 pts)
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
    });
  })();

  // 7. Indexability (10 pts)
  const robotsDirectives = $('meta[name="robots" i], meta[name="googlebot" i]')
    .map((_idx, el) => ($(el).attr('content') ?? '').toLowerCase())
    .get()
    .join(', ');

  const indexabilityCheck = (() => {
    if (/\bnoindex\b/i.test(robotsDirectives)) {
      return createAuditCheck({
        id: 'seo.indexability',
        category: 'seo',
        title: 'Search & Crawler Indexability',
        status: 'fail',
        maxPoints: 10,
        summary: 'Robots meta contains "noindex", preventing search and some ad crawlers from indexing.',
        evidence: [`robots="${robotsDirectives}"`],
        remediation: 'Remove "noindex" from production landing pages unless intentionally gated.',
      });
    }

    if (/\bnofollow\b/i.test(robotsDirectives)) {
      return createAuditCheck({
        id: 'seo.indexability',
        category: 'seo',
        title: 'Search & Crawler Indexability',
        status: 'warn',
        maxPoints: 10,
        summary: 'Robots meta uses "nofollow", limiting outbound link crawling.',
        evidence: [`robots="${robotsDirectives}"`],
        remediation: 'Switch robots meta to "index, follow" unless outbound links must remain unfollowed.',
      });
    }

    return createAuditCheck({
      id: 'seo.indexability',
      category: 'seo',
      title: 'Search & Crawler Indexability',
      status: 'pass',
      maxPoints: 10,
      summary: 'Page is indexable with no blocking robots meta directives.',
      evidence: [robotsDirectives ? `robots="${robotsDirectives}"` : 'No restrictive robots directives found.'],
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
    indexabilityCheck,
  ];
}
