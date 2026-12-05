import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

import {
  analyzeRobotsTxt,
  extractAssetSignals,
} from '@/lib/auditor/extractors/assets';
import { extractConsentSignals } from '@/lib/auditor/extractors/consent';
import { extractPixels } from '@/lib/auditor/extractors/pixels';
import { extractStructuredData } from '@/lib/auditor/extractors/structured-data';
import { runAudit } from '@/lib/auditor';

describe('v2 deep ad-tech and Shopify extractors', () => {
  it('parses Shopify Web Pixels config, multi-network pixels, conversion events, and Liquid placeholders', () => {
    const html = `
      <html lang="en">
        <head>
          <script id="web-pixels-manager-setup">
            var config = {
              webPixelsConfigList: [
                { id: "facebook_pixel", configuration: "{\\"pixel_id\\":\\"298374651029384\\"}" },
                { id: "google_analytics_4", configuration: "{\\"measurement_id\\":\\"G-SHOPIFY42\\"}" }
              ]
            };
          </script>
          <script>
            Shopify.shop = "glow-studio.myshopify.com";
            gtag('config', 'G-MAIN12345', { transport_url: 'https://metrics.glowstudio.com' });
            pintrk('load', '2612345678901');
            pintrk('track', 'pagevisit');
            snaptr('init', '12345678-1234-1234-1234-123456789012');
            _linkedin_partner_id = "5544332";
            rdt('init', 't2_ab12cd34');
            fbq('init', '{{ settings.meta_pixel_id }}');
            fbq('track', 'ViewContent');
          </script>
        </head>
      </html>
    `;

    const result = extractPixels(cheerio.load(html), html);
    expect(result.isShopifyDetected).toBe(true);
    expect(result.hasShopifyWebPixel).toBe(true);
    expect(result.hasServerSideGtmHint).toBe(true);
    expect(result.shopify.liquidTemplatesDetected).toBe(true);
    expect(result.detectedConversionEvents).toContain('ViewContent');
    expect(result.detectedConversionEvents).toContain('pagevisit');

    const wpMeta = result.pixels.find(
      (p) => p.vendor === 'meta' && p.id === '298374651029384'
    );
    expect(wpMeta?.sourceContext).toBe('shopify_web_pixel');
    expect(wpMeta?.status).toBe('valid');

    expect(result.pixels.find((p) => p.vendor === 'pinterest')?.status).toBe('valid');
    expect(result.pixels.find((p) => p.vendor === 'snapchat')?.status).toBe('valid');
    expect(result.pixels.find((p) => p.vendor === 'linkedin')?.status).toBe('valid');
    expect(result.pixels.find((p) => p.vendor === 'reddit')?.status).toBe('valid');

    // Liquid {{ ... }} token must NOT create a malformed pixel entry
    expect(
      result.pixels.some((p) => p.id.includes('settings.meta_pixel_id'))
    ).toBe(false);
  });

  it('detects Consent Mode v2 order violations and missing v2 keys', () => {
    const outOfOrderHtml = `
      <html>
        <head>
          <script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC12345"></script>
          <script>
            gtag('config', 'G-ABC12345');
            gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied' });
          </script>
        </head>
      </html>
    `;
    const consent = extractConsentSignals(cheerio.load(outOfOrderHtml));
    expect(consent.hasConsentModeDefault).toBe(true);
    expect(consent.hasV2Params).toBe(false);
    expect(consent.consentBeforeTags).toBe(false);
  });

  it('validates Product JSON-LD parity, UTM canonical pollution, SPA shells, and robots.txt crawler blocks', () => {
    const html = `
      <html lang="en">
        <head>
          <title>Spa Shop</title>
          <link rel="canonical" href="https://shop.example.com/item?utm_source=meta&fbclid=123" />
          <script type="application/ld+json">
            { "@context": "https://schema.org", "@type": "Product", "name": "Serum", "offers": { "@type": "Offer", "price": "29.00" } }
          </script>
          <script defer src="https://cdn.example.com/bundle.js"></script>
        </head>
        <body>
          <div id="root"></div>
          <img src="http://insecure.example.com/pic.jpg" alt="pic" width="100" height="100" />
        </body>
      </html>
    `;
    const $ = cheerio.load(html);
    const structured = extractStructuredData($, 'https://shop.example.com/item');
    expect(structured.hasCanonicalUtmPollution).toBe(true);
    expect(structured.productParity.hasProductSchema).toBe(true);
    expect(structured.productParity.missingFields).toContain('offers.priceCurrency');

    const assets = extractAssetSignals($, 'https://shop.example.com/item');
    expect(assets.isLikelySpaShell).toBe(true);
    expect(assets.mixedContentUrls).toContain('http://insecure.example.com/pic.jpg');

    const robots = analyzeRobotsTxt(
      200,
      `User-agent: AdsBot-Google\nDisallow: /\nSitemap: https://shop.example.com/sitemap.xml`
    );
    expect(robots.summary.status).toBe('blocked_adsbot');
    expect(robots.sitemapDetected).toBe(true);

    const audit = runAudit({
      mode: 'url',
      html,
      target: 'https://shop.example.com/item',
      robotsTxt: robots.summary,
      sitemapDetected: robots.sitemapDetected,
    });
    expect(audit.categories.seo.checks.find((c) => c.id === 'seo.indexability')?.status).toBe('fail');
    expect(audit.categories.seo.checks.find((c) => c.id === 'seo.canonical_url')?.status).toBe('warn');
    expect(audit.categories.performance.checks.find((c) => c.id === 'performance.transport_and_mixed_content')?.status).toBe('fail');
  });

  it('flags Meta Personal Attributes framing and Shopify password-protected gates', () => {
    const html = `
      <html lang="en">
        <body>
          <main>
            <h1>Are you struggling with your acne?</h1>
            <form action="/password" method="post">
              <input type="password" name="password" aria-label="Store password" />
            </form>
          </main>
        </body>
      </html>
    `;
    const audit = runAudit({ mode: 'html', html, target: 'locked-store' });
    expect(audit.metadata.isPasswordProtected).toBe(true);
    const claimCheck = audit.categories.compliance.checks.find(
      (c) => c.id === 'compliance.no_prohibited_claims'
    );
    expect(claimCheck?.status).toBe('fail');
    expect(claimCheck?.evidence.some((e) => e.includes('password gate'))).toBe(true);
    expect(claimCheck?.evidence.some((e) => e.includes('Personal Attributes'))).toBe(true);
  });
});
