import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

import { extractPixels } from '@/lib/auditor/extractors/pixels';

describe('extractPixels', () => {
  it('extracts and deduplicates Shopify, GA4, GTM, Meta Pixel, Google Ads, and TikTok tags', () => {
    const html = `
      <html>
        <head>
          <script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123456"></script>
          <script defer src="https://cdn.shopify.com/shopifycloud/web-pixels-manager/storefront.js"></script>
          <script>
            Shopify.shop = "demo-brand.myshopify.com";
            gtag('config', 'G-ABC123456');
            gtag('config', 'AW-987654321');
            (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':1});})(window,document,'script','dataLayer','GTM-VALID99');
            fbq('init', '148290341827364');
            ttq.load('C9K2A12345678901234');
          </script>
        </head>
        <body>
          <noscript>
            <iframe src="https://www.googletagmanager.com/ns.html?id=GTM-VALID99"></iframe>
            <img src="https://www.facebook.com/tr?id=148290341827364&ev=PageView&noscript=1" />
          </noscript>
        </body>
      </html>
    `;

    const result = extractPixels(cheerio.load(html));
    expect(result.isShopifyDetected).toBe(true);
    expect(result.hasShopifyWebPixel).toBe(true);
    expect(result.hasGtmNoscript).toBe(true);
    expect(result.hasMetaNoscript).toBe(true);

    const meta = result.pixels.find((p) => p.vendor === 'meta');
    expect(meta).toMatchObject({
      id: '148290341827364',
      status: 'valid',
      occurrences: 2,
      jsInitCount: 1,
    });

    const gtm = result.pixels.find((p) => p.vendor === 'gtm');
    expect(gtm).toMatchObject({
      id: 'GTM-VALID99',
      status: 'valid',
      occurrences: 2,
      jsInitCount: 1,
    });

    expect(result.pixels.find((p) => p.vendor === 'ga4')?.status).toBe('valid');
    expect(result.pixels.find((p) => p.vendor === 'google_ads')?.status).toBe('valid');
    expect(result.pixels.find((p) => p.vendor === 'tiktok')?.status).toBe('valid');
  });

  it('flags placeholder, malformed, legacy UA, and duplicate JS pixel initializations', () => {
    const html = `
      <html>
        <head>
          <script>
            ga('create', 'UA-123456-1', 'auto');
            gtag('config', 'G-XXXXXXXXXX');
            fbq('init', '123456789012345');
            fbq('init', '123456789012345');
            fbq('init', '12345');
          </script>
        </head>
      </html>
    `;

    const result = extractPixels(cheerio.load(html));

    expect(result.pixels.find((p) => p.vendor === 'ua')?.status).toBe('legacy');
    expect(result.pixels.find((p) => p.vendor === 'ga4')?.status).toBe('placeholder');

    const placeholderMeta = result.pixels.find(
      (p) => p.vendor === 'meta' && p.id === '123456789012345'
    );
    expect(placeholderMeta?.status).toBe('placeholder');
    expect(placeholderMeta?.jsInitCount).toBe(2);

    const malformedMeta = result.pixels.find(
      (p) => p.vendor === 'meta' && p.id === '12345'
    );
    expect(malformedMeta?.status).toBe('malformed');
  });

  it('ignores extra query parameters like fbclid and ignores dynamic variable fbq calls', () => {
    const html = `
      <html>
        <head>
          <script>
            var pixelId = '148290341827364';
            fbq('init', pixelId);
          </script>
        </head>
        <body>
          <noscript>
            <img src="https://www.facebook.com/tr?id=148290341827364&fbclid=IwAR9xyz" />
          </noscript>
        </body>
      </html>
    `;
    const result = extractPixels(cheerio.load(html));
    expect(result.pixels).toHaveLength(1);
    expect(result.pixels[0]).toMatchObject({
      vendor: 'meta',
      id: '148290341827364',
      status: 'valid',
    });
  });
});
