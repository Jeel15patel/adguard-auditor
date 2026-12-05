import type { AuditPreset } from '@/lib/types/audit';

export const COMPLIANT_SHOPIFY_DTC_PRESET: AuditPreset = {
  id: 'compliant-shopify-dtc',
  label: 'Shopify DTC Store (Ad-Ready)',
  shortLabel: 'Shopify Store (Healthy)',
  description:
    'Passes GA4, GTM, Meta Pixel, Shopify Web Pixels, Consent Mode v2, policy links, SEO, and accessibility.',
  sourceLabel: 'aura-botanicals.myshopify.com/products/vitamin-c-serum',
  expectedBand: '90–100 (Grade A)',
  html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Aura Botanicals Vitamin C Barrier Serum — Daily Radiance</title>
  <meta name="description" content="Dermatologist-tested Vitamin C and ceramide serum designed for daily hydration. Free shipping over $50 and 30-day money-back guarantee." />
  <link rel="canonical" href="https://aurabotanicals.example.com/products/vitamin-c-serum" />
  <meta property="og:title" content="Aura Botanicals Vitamin C Barrier Serum" />
  <meta property="og:description" content="Daily brightening hydration backed by our 30-day customer satisfaction guarantee." />
  <meta property="og:image" content="https://cdn.shopify.com/s/files/1/0001/serum-og.jpg" />
  <meta property="og:site_name" content="Aura Botanicals" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="robots" content="index, follow" />
  <link rel="stylesheet" href="https://cdn.shopify.com/s/files/1/0001/theme.css" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": "Aura Botanicals Vitamin C Barrier Serum",
    "image": "https://cdn.shopify.com/s/files/1/0001/serum-og.jpg",
    "offers": {
      "@type": "Offer",
      "price": "38.00",
      "priceCurrency": "USD",
      "availability": "https://schema.org/InStock"
    }
  }
  </script>
  <script>
    window.Shopify = window.Shopify || {};
    Shopify.shop = "aura-botanicals.myshopify.com";
    Shopify.customerPrivacy = { userCanBeTracked: () => true };
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('config', 'G-9XK2LMN123');
    (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});})(window,document,'script','dataLayer','GTM-K7M9P2Q');
    !function(f,b,e,v,n,t,s){if(f.fbq)return;}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', '148290341827364');
    fbq('track', 'PageView');
  </script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-9XK2LMN123"></script>
  <script defer src="https://cdn.shopify.com/shopifycloud/web-pixels-manager/storefront.js"></script>
</head>
<body>
  <noscript>
    <iframe src="https://www.googletagmanager.com/ns.html?id=GTM-K7M9P2Q" height="0" width="0"></iframe>
    <img height="1" width="1" alt="" src="https://www.facebook.com/tr?id=148290341827364&ev=PageView&noscript=1" />
  </noscript>
  <header>
    <nav aria-label="Primary navigation">
      <a href="/">Aura Botanicals</a>
      <a href="/collections/all">Shop Skincare</a>
      <a href="/pages/contact">Contact Us</a>
    </nav>
  </header>
  <main>
    <h1>Brighter, Resilient Skin in Your Daily Routine</h1>
    <p>Formulated with 15% stabilized Vitamin C and plant ceramides for gentle morning hydration.</p>
    <img src="https://cdn.shopify.com/s/files/1/0001/serum-hero.webp" alt="Aura Botanicals 30ml Vitamin C dropper bottle" width="640" height="640" />
    <form action="/cart/add" method="post">
      <label for="pack-size">Select Size</label>
      <select id="pack-size" name="id">
        <option value="101">30ml Single Bottle — $38</option>
        <option value="102">60ml Value Duo — $68</option>
      </select>
      <button type="submit">Add to Bag</button>
    </form>
  </main>
  <div id="cookie-consent-banner">
    <p>Manage your cookie preferences at any time.</p>
    <button type="button">Accept Cookies</button>
  </div>
  <footer>
    <p>Aura Botanicals LLC · 420 Mercer St, Austin, TX · <a href="mailto:support@aurabotanicals.example.com">support@aurabotanicals.example.com</a></p>
    <a href="/policies/privacy-policy">Privacy Policy</a>
    <a href="/policies/terms-of-service">Terms of Service</a>
    <a href="/policies/refund-policy">Refund &amp; Shipping Policy</a>
    <a href="/pages/contact">Contact Us</a>
  </footer>
</body>
</html>`,
};
