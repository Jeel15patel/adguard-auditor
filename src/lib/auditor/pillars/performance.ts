import type { CheerioAPI } from 'cheerio';

import type { AssetExtractionResult } from '@/lib/auditor/extractors/assets';
import { createAuditCheck } from '@/lib/auditor/scoring';
import type { AuditCheck, SecurityHeadersSummary } from '@/lib/types/audit';

export interface PerformanceEvaluationContext {
  assets?: AssetExtractionResult;
  securityHeaders?: SecurityHeadersSummary;
  redirectCount?: number;
  targetUrl?: string;
}

export function evaluatePerformancePillar(
  $: CheerioAPI,
  ctx: PerformanceEvaluationContext = {}
): AuditCheck[] {
  // 1. HTML lang attribute (14 pts)
  const langAttr = ($('html').attr('lang') ?? '').trim();
  const hasHtmlTag = $('html').length > 0;
  const htmlLangCheck = (() => {
    if (/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(langAttr)) {
      return createAuditCheck({
        id: 'performance.html_lang',
        category: 'performance',
        title: 'HTML Language Attribute',
        status: 'pass',
        maxPoints: 14,
        summary: `Valid document language attribute detected (lang="${langAttr}").`,
        evidence: [`<html lang="${langAttr}">`],
        remediation: 'No action needed.',
      });
    }

    if (hasHtmlTag && langAttr !== '') {
      return createAuditCheck({
        id: 'performance.html_lang',
        category: 'performance',
        title: 'HTML Language Attribute',
        status: 'warn',
        maxPoints: 14,
        summary: `Document lang="${langAttr}" does not match standard BCP-47 language codes.`,
        evidence: [`<html lang="${langAttr}">`],
        remediation: 'Set a standard BCP-47 lang attribute such as lang="en" or lang="en-US".',
      });
    }

    return createAuditCheck({
      id: 'performance.html_lang',
      category: 'performance',
      title: 'HTML Language Attribute',
      status: 'fail',
      maxPoints: 14,
      summary: 'Missing lang attribute on <html> element (required for screen readers).',
      evidence: ['<html> element is missing a lang attribute.'],
      remediation: 'Add lang="en" (or your store locale) to the root <html> element.',
    });
  })();

  // 2. Image Alt Text Coverage (20 pts)
  const images = $('img').toArray();
  const missingAltImages = images.filter((img) => $(img).attr('alt') === undefined);
  const altCheck = (() => {
    if (images.length === 0) {
      return createAuditCheck({
        id: 'performance.image_alt_text',
        category: 'performance',
        title: 'Image Alt Attribute Coverage',
        status: 'pass',
        maxPoints: 20,
        summary: 'No <img> elements missing alt attributes (0 images on page).',
        evidence: ['0 <img> elements inspected.'],
        remediation: 'Ensure any added product images include descriptive alt text.',
      });
    }

    const withAlt = images.length - missingAltImages.length;
    const ratio = (withAlt / images.length) * 100;

    if (missingAltImages.length === 0) {
      return createAuditCheck({
        id: 'performance.image_alt_text',
        category: 'performance',
        title: 'Image Alt Attribute Coverage',
        status: 'pass',
        maxPoints: 20,
        summary: `All ${images.length} image(s) include an alt attribute (100% coverage).`,
        evidence: [`${withAlt}/${images.length} images have alt attributes.`],
        remediation: 'Use alt="" strictly for purely decorative icons.',
      });
    }

    const sampleEvidence = missingAltImages
      .slice(0, 3)
      .map((img) => `<img src="${$(img).attr('src') ?? '(no src)'}">`);

    if (ratio >= 70) {
      return createAuditCheck({
        id: 'performance.image_alt_text',
        category: 'performance',
        title: 'Image Alt Attribute Coverage',
        status: 'warn',
        maxPoints: 20,
        summary: `${withAlt}/${images.length} images (${Math.round(ratio)}%) have alt attributes.`,
        evidence: sampleEvidence,
        remediation: 'Add descriptive alt attributes to all remaining product and hero images.',
      });
    }

    return createAuditCheck({
      id: 'performance.image_alt_text',
      category: 'performance',
      title: 'Image Alt Attribute Coverage',
      status: 'fail',
      maxPoints: 20,
      summary: `Only ${withAlt}/${images.length} images (${Math.round(ratio)}%) have alt attributes.`,
      evidence: sampleEvidence,
      remediation:
        'Add descriptive alt="..." attributes to every product photo and informative image.',
    });
  })();

  // 3. Render-Blocking Head Scripts & Stylesheets (20 pts)
  const blockingScripts: string[] = [];
  if (ctx.assets) {
    blockingScripts.push(...ctx.assets.blockingHeadScripts);
  } else {
    $('head script[src]').each((_idx, el) => {
      const src = ($(el).attr('src') ?? '').trim();
      const hasAsync = $(el).attr('async') !== undefined;
      const hasDefer = $(el).attr('defer') !== undefined;
      const isModule = ($(el).attr('type') ?? '').trim().toLowerCase() === 'module';
      if (!hasAsync && !hasDefer && !isModule) {
        blockingScripts.push(`<script src="${src}">`);
      }
    });
  }
  const blockingCssCount = ctx.assets?.blockingStylesheets.length ?? 0;

  const blockingCheck = (() => {
    if (blockingScripts.length === 0 && blockingCssCount <= 4) {
      return createAuditCheck({
        id: 'performance.render_blocking_scripts',
        category: 'performance',
        title: 'Non-Blocking Head Scripts & Assets',
        status: 'pass',
        maxPoints: 20,
        summary: 'Zero render-blocking external scripts found inside <head>.',
        evidence: [
          'All external <head> scripts use async, defer, or type="module".',
          ...(blockingCssCount > 0 ? [`${blockingCssCount} render-blocking stylesheet(s) in <head>`] : []),
        ],
        remediation: 'Keep third-party pixels and app scripts asynchronous to protect LCP/FCP.',
      });
    }

    if (blockingScripts.length <= 2) {
      return createAuditCheck({
        id: 'performance.render_blocking_scripts',
        category: 'performance',
        title: 'Non-Blocking Head Scripts & Assets',
        status: 'warn',
        maxPoints: 20,
        summary:
          blockingScripts.length > 0
            ? `Found ${blockingScripts.length} render-blocking external script(s) in <head>.`
            : `Found ${blockingCssCount} blocking stylesheets in <head>; consider inlining critical CSS.`,
        evidence: [
          ...blockingScripts,
          ...(blockingCssCount > 4 ? [`${blockingCssCount} external stylesheets in <head>`] : []),
        ],
        remediation: 'Add async or defer attributes to non-critical <head> scripts.',
        fixSnippet: {
          label: 'Non-Blocking Script Loading',
          language: 'html',
          code: `<script defer src="https://cdn.example.com/your-script.js"></script>`,
        },
      });
    }

    return createAuditCheck({
      id: 'performance.render_blocking_scripts',
      category: 'performance',
      title: 'Non-Blocking Head Scripts & Assets',
      status: 'fail',
      maxPoints: 20,
      summary: `Found ${blockingScripts.length} render-blocking external scripts in <head>, delaying First Contentful Paint.`,
      evidence: blockingScripts.slice(0, 5),
      remediation:
        'Add async or defer to third-party scripts or move them to the end of <body>.',
      fixSnippet: {
        label: 'Non-Blocking Script Loading',
        language: 'html',
        code: `<script defer src="https://cdn.example.com/your-script.js"></script>`,
      },
    });
  })();

  // 4. Image CLS Dimensions (14 pts)
  const sizedImages = images.filter(
    (img) => Boolean($(img).attr('width')) && Boolean($(img).attr('height'))
  );
  const clsCheck = (() => {
    if (images.length === 0) {
      return createAuditCheck({
        id: 'performance.image_cls_hints',
        category: 'performance',
        title: 'Explicit Image Dimensions (CLS Prevention)',
        status: 'pass',
        maxPoints: 14,
        summary: 'No un-dimensioned <img> tags found.',
        evidence: ['0 <img> tags inspected.'],
        remediation: 'Always set width and height attributes on future <img> tags.',
      });
    }

    const ratio = (sizedImages.length / images.length) * 100;
    if (ratio >= 80) {
      return createAuditCheck({
        id: 'performance.image_cls_hints',
        category: 'performance',
        title: 'Explicit Image Dimensions (CLS Prevention)',
        status: 'pass',
        maxPoints: 14,
        summary: `${sizedImages.length}/${images.length} images declare explicit width and height attributes.`,
        evidence: [`${Math.round(ratio)}% of images specify width & height.`],
        remediation: 'Keep explicit aspect ratios on hero and product imagery to avoid CLS.',
      });
    }

    const unsizedSamples = images
      .filter((img) => !$(img).attr('width') || !$(img).attr('height'))
      .slice(0, 3)
      .map((img) => `<img src="${$(img).attr('src') ?? '(no src)'}">`);

    if (ratio >= 30) {
      return createAuditCheck({
        id: 'performance.image_cls_hints',
        category: 'performance',
        title: 'Explicit Image Dimensions (CLS Prevention)',
        status: 'warn',
        maxPoints: 14,
        summary: `Only ${sizedImages.length}/${images.length} images (${Math.round(ratio)}%) specify width and height.`,
        evidence: unsizedSamples,
        remediation: 'Add explicit width and height attributes so browsers reserve space before loading.',
      });
    }

    return createAuditCheck({
      id: 'performance.image_cls_hints',
      category: 'performance',
      title: 'Explicit Image Dimensions (CLS Prevention)',
      status: 'fail',
      maxPoints: 14,
      summary: `Only ${sizedImages.length}/${images.length} images specify width and height; high layout shift (CLS) risk.`,
      evidence: unsizedSamples,
      remediation: 'Add width and height attributes (or CSS aspect-ratio) to all <img> tags.',
    });
  })();

  // 5. Accessible Interactive Controls (14 pts)
  const unlabeledControls: string[] = [];

  $('button, a[href]').each((_idx, el) => {
    const tagName = el.tagName?.toLowerCase() ?? 'control';
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const ariaLabel = ($(el).attr('aria-label') ?? '').trim();
    const ariaLabelledBy = ($(el).attr('aria-labelledby') ?? '').trim();
    const title = ($(el).attr('title') ?? '').trim();
    const hasChildImgAlt =
      $(el)
        .find('img[alt]')
        .toArray()
        .some((img) => ($(img).attr('alt') ?? '').trim() !== '');

    if (!text && !ariaLabel && !ariaLabelledBy && !title && !hasChildImgAlt) {
      unlabeledControls.push(`<${tagName}> with no accessible text or aria-label`);
    }
  });

  const labelForIds = new Set<string>();
  $('label[for]').each((_idx, labelEl) => {
    const forId = ($(labelEl).attr('for') ?? '').trim();
    if (forId) {
      labelForIds.add(forId);
    }
  });

  $('input, select, textarea').each((_idx, el) => {
    const tagName = el.tagName?.toLowerCase() ?? 'input';
    const type = ($(el).attr('type') ?? 'text').trim().toLowerCase();
    if (tagName === 'input' && type === 'hidden') return;

    const ariaLabel = ($(el).attr('aria-label') ?? '').trim();
    const ariaLabelledBy = ($(el).attr('aria-labelledby') ?? '').trim();
    const title = ($(el).attr('title') ?? '').trim();
    const value = ($(el).attr('value') ?? '').trim();
    const id = ($(el).attr('id') ?? '').trim();
    const isWrappedByLabel = $(el).closest('label').length > 0;
    const hasExplicitLabel = id !== '' && labelForIds.has(id);

    const isButtonInput =
      tagName === 'input' &&
      (type === 'submit' || type === 'button' || type === 'reset');

    if (isButtonInput) {
      if (!value && !ariaLabel && !ariaLabelledBy && !title) {
        unlabeledControls.push(`<input type="${type}"> missing value or aria-label`);
      }
      return;
    }

    if (!isWrappedByLabel && !hasExplicitLabel && !ariaLabel && !ariaLabelledBy && !title) {
      unlabeledControls.push(
        `<${tagName}${type && tagName === 'input' ? ` type="${type}"` : ''}> missing <label> or aria-label`
      );
    }
  });

  const controlsCheck = (() => {
    if (unlabeledControls.length === 0) {
      return createAuditCheck({
        id: 'performance.accessible_controls',
        category: 'performance',
        title: 'Accessible Controls & Form Labels',
        status: 'pass',
        maxPoints: 14,
        summary: 'All buttons, links, and form fields have accessible labels.',
        evidence: ['0 unlabeled interactive controls detected.'],
        remediation: 'Continue pairing form inputs with explicit <label for="..."> elements.',
      });
    }

    if (unlabeledControls.length <= 2) {
      return createAuditCheck({
        id: 'performance.accessible_controls',
        category: 'performance',
        title: 'Accessible Controls & Form Labels',
        status: 'warn',
        maxPoints: 14,
        summary: `Found ${unlabeledControls.length} interactive control(s) missing accessible labels.`,
        evidence: unlabeledControls,
        remediation: 'Add aria-label to icon-only buttons and <label for="..."> to form inputs.',
      });
    }

    return createAuditCheck({
      id: 'performance.accessible_controls',
      category: 'performance',
      title: 'Accessible Controls & Form Labels',
      status: 'fail',
      maxPoints: 14,
      summary: `Found ${unlabeledControls.length} unlabeled interactive controls or form inputs.`,
      evidence: unlabeledControls.slice(0, 5),
      remediation:
        'Provide explicit <label>, visible text, or aria-label attributes for every interactive element.',
    });
  })();

  // 6. Semantic Main Landmark & DOM Weight (10 pts)
  const hasMain = $('main, [role="main"]').length > 0;
  const domNodeCount = $('*').length;
  let inlineAssetBytes = 0;
  $('script:not([src]), style').each((_idx, el) => {
    inlineAssetBytes += Buffer.byteLength($(el).html() ?? '', 'utf8');
  });
  const inlineLimitBytes = 150 * 1024;
  const isHeavyInline = inlineAssetBytes > inlineLimitBytes;

  const landmarkDomCheck = (() => {
    if (hasMain && domNodeCount <= 1500 && !isHeavyInline) {
      return createAuditCheck({
        id: 'performance.landmark_and_dom_weight',
        category: 'performance',
        title: 'Main Landmark & Lightweight DOM',
        status: 'pass',
        maxPoints: 10,
        summary: `Semantic <main> landmark present with lean DOM (${domNodeCount} nodes, ${Math.round(inlineAssetBytes / 1024)} KB inline code).`,
        evidence: [
          `<main> landmark: present`,
          `DOM nodes: ${domNodeCount}`,
          `Inline script/style size: ${inlineAssetBytes} bytes`,
        ],
        remediation: 'Keep DOM node count under 1,500 to ensure snappy mobile interactivity.',
      });
    }

    if ((!hasMain && domNodeCount > 1500) || domNodeCount > 3000) {
      return createAuditCheck({
        id: 'performance.landmark_and_dom_weight',
        category: 'performance',
        title: 'Main Landmark & Lightweight DOM',
        status: 'fail',
        maxPoints: 10,
        summary: `High DOM complexity (${domNodeCount} nodes)${!hasMain ? ' and missing <main> landmark' : ''}.`,
        evidence: [
          `<main> landmark: ${hasMain ? 'present' : 'missing'}`,
          `DOM nodes: ${domNodeCount}`,
          `Inline script/style size: ${inlineAssetBytes} bytes`,
        ],
        remediation:
          'Wrap primary page content in <main> and simplify nested Shopify sections/app widgets.',
      });
    }

    const reasons: string[] = [];
    if (!hasMain) reasons.push('missing <main> landmark');
    if (domNodeCount > 1500) reasons.push(`${domNodeCount} DOM nodes (>1,500)`);
    if (isHeavyInline) {
      reasons.push(`${Math.round(inlineAssetBytes / 1024)} KB inline script/style (>150 KB)`);
    }

    return createAuditCheck({
      id: 'performance.landmark_and_dom_weight',
      category: 'performance',
      title: 'Main Landmark & Lightweight DOM',
      status: 'warn',
      maxPoints: 10,
      summary: `Needs improvement: ${reasons.join(', ')}.`,
      evidence: [
        `<main> landmark: ${hasMain ? 'present' : 'missing'}`,
        `DOM nodes: ${domNodeCount}`,
        `Inline script/style size: ${inlineAssetBytes} bytes`,
      ],
      remediation: 'Use a semantic <main> landmark and trim unused inline scripts or DOM wrappers.',
    });
  })();

  // 7. Transport, Mixed Content, Referrer Attribution & SPA Shell (8 pts)
  const mixedCount = ctx.assets?.mixedContentUrls.length ?? 0;
  const referrerPolicy = ctx.securityHeaders?.referrerPolicy?.toLowerCase() ?? '';
  const unsafeReferrer = referrerPolicy === 'no-referrer' || referrerPolicy === 'same-origin';
  const tooManyRedirects = (ctx.redirectCount ?? 0) > 1;
  const isHttpTarget = Boolean(ctx.targetUrl && /^http:\/\//i.test(ctx.targetUrl));
  const isSpaShell = ctx.assets?.isLikelySpaShell ?? false;

  const transportCheck = (() => {
    if (isHttpTarget || mixedCount > 0) {
      return createAuditCheck({
        id: 'performance.transport_and_mixed_content',
        category: 'performance',
        title: 'HTTPS, Mixed Content & Attribution Headers',
        status: 'fail',
        maxPoints: 8,
        summary: isHttpTarget
          ? 'Landing page served over insecure http:// instead of https://.'
          : `Detected ${mixedCount} insecure http:// asset(s) loaded on an https:// page.`,
        evidence: [
          ...(isHttpTarget ? [`Target URL: ${ctx.targetUrl}`] : []),
          ...(ctx.assets?.mixedContentUrls.slice(0, 3) ?? []),
        ],
        remediation: 'Serve the landing page and all scripts/images strictly over HTTPS.',
      });
    }

    if (unsafeReferrer || tooManyRedirects || isSpaShell) {
      const notes: string[] = [];
      if (unsafeReferrer) {
        notes.push(`Referrer-Policy="${referrerPolicy}" strips attribution referrers`);
      }
      if (tooManyRedirects) {
        notes.push(`${ctx.redirectCount} redirect hops add latency & risk stripping click IDs`);
      }
      if (isSpaShell) {
        notes.push('Page appears to be a client-rendered JS/SPA shell (#root/#__next with minimal static HTML)');
      }
      return createAuditCheck({
        id: 'performance.transport_and_mixed_content',
        category: 'performance',
        title: 'HTTPS, Mixed Content & Attribution Headers',
        status: 'warn',
        maxPoints: 8,
        summary: notes.join('; '),
        evidence: [
          ...notes,
          ...(ctx.assets?.thirdPartyHosts.length
            ? [`Third-party hosts (${ctx.assets.thirdPartyHosts.length}): ${ctx.assets.thirdPartyHosts.slice(0, 5).join(', ')}`]
            : []),
        ],
        remediation:
          'Avoid multiple ad redirects, use strict-origin-when-cross-origin Referrer-Policy, and SSR key landing content.',
      });
    }

    return createAuditCheck({
      id: 'performance.transport_and_mixed_content',
      category: 'performance',
      title: 'HTTPS, Mixed Content & Attribution Headers',
      status: 'pass',
      maxPoints: 8,
      summary: 'Clean HTTPS transport, zero mixed content, and healthy redirect/attribution posture.',
      evidence: [
        ...(ctx.securityHeaders?.hsts ? ['HSTS header enabled'] : ['Static HTML transport check passed']),
        ...(ctx.assets?.thirdPartyHosts.length
          ? [`Third-party hosts (${ctx.assets.thirdPartyHosts.length}): ${ctx.assets.thirdPartyHosts.slice(0, 5).join(', ')}`]
          : []),
      ],
      remediation: 'Continue auditing third-party script hosts periodically to keep LCP fast.',
    });
  })();

  return [
    htmlLangCheck,
    altCheck,
    blockingCheck,
    clsCheck,
    controlsCheck,
    landmarkDomCheck,
    transportCheck,
  ];
}
