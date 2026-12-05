# AdGuard Auditor

**Landing Page, Shopify & Ad-Compliance Pixel Auditor** built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS**, **Cheerio**, **Zod**, and **Vitest**.

AdGuard Auditor inspects live landing pages or raw Shopify Liquid / HTML markup and scores ad readiness across four weighted pillars (**Tracking & Pixels**, **Ad Compliance & Trust**, **Mobile, SEO & OpenGraph**, and **Performance & A11y Hints**), surfacing concrete HTML evidence, live Google Search & Meta preview cards, and copy-paste fix snippets before paid media budgets go live.

---

## Key Features

- **Dual Scan Modes (`POST /api/audit` + Non-Blocking `POST /api/pagespeed`)**
  - **Live URL Scan:** Fetches external HTML and `/robots.txt` through an SSRF-hardened fetcher (`safeFetchHtml` / `safeFetchText`) with pinned DNS socket resolution, redirect-hop validation, content-type enforcement, and zip-bomb payload caps, then fetches Google PageSpeed Insights asynchronously so core checks load immediately.
  - **HTML / Shopify Liquid Snippet Scan:** Deterministic zero-network parsing for pre-launch Shopify templates (Liquid-aware `{{ ... }}` guard) or bot-protected pages.
- **3 Built-In Demo Presets:** One-click inspection for a healthy Shopify DTC storefront (`Grade A`), a policy-risky ad funnel (`Grade F`), and a partial-tracking SaaS page (`Grade C/D`).
- **Expanded Pixel, Conversion Event & Shopify Web Pixel Extractor:**
  - Detects and validates **Shopify** (`Shopify.shop`, `cdn.shopify.com`, `#web-pixels-manager-setup` `webPixelsConfigList`), **GA4 (`G-*`)**, **Google Tag Manager (`GTM-*`)**, **Meta Pixel (`fbq`)**, **Google Ads (`AW-*`)**, **TikTok (`ttq`)**, **Pinterest (`pintrk`)**, **Snapchat (`snaptr`)**, **LinkedIn (`_linkedin_partner_id`)**, **Microsoft Bing UET**, **Reddit (`rdt`)**, and legacy **Universal Analytics (`UA-*`)**.
  - Extracts conversion events (`PageView`, `ViewContent`, `Purchase`, etc.), detects server-side GTM hints (`transport_url`), flags placeholders/malformed IDs, and avoids false duplicate counts on `<noscript>` fallbacks.
- **4-Pillar Deterministic Scoring (0–100):**
  - `Tracking & Pixels` (**30%**) — Analytics setup, conversion pixels, valid IDs, duplicate-init guard, legacy UA check, `<noscript>` / Shopify Web Pixel context.
  - `Ad Compliance & Trust` (**30%**) — Clickable Privacy Policy, Terms of Service, Refund/Shipping Policy, verifiable Contact identity, prohibited claims, **Meta Personal Attributes** framing & **Shopify password-gate** detection, plus **Consent Mode v2** (`ad_user_data`, `ad_personalization`, script order before tags, `Shopify.customerPrivacy`, CMP banners).
  - `Mobile, SEO & OpenGraph` (**20%**) — Viewport meta, `<title>`, meta description, single `<h1>`, canonical URL + **UTM/click-ID canonical pollution check**, OpenGraph tags, **JSON-LD `Product` / `Offer` Merchant Center parity**, and indexability (`meta robots`, HTTP **`X-Robots-Tag`**, `/robots.txt` **`AdsBot-Google` / `facebookexternalhit`** rules).
  - `Performance & A11y Hints` (**20%**) — `<html lang>`, image `alt` coverage, non-blocking `<head>` scripts/stylesheets, explicit image `width`/`height` (CLS prevention), labeled interactive controls, `<main>` landmark & DOM weight, **mixed content (`http://`)**, redirect hops, `Referrer-Policy`, and **SPA empty-shell** detection.
- **Async Live Core Web Vitals (`PAGESPEED_API_KEY`):** Queries Google PageSpeed Insights v5 (`18s` timeout) for Mobile Performance, Accessibility & SEO scores, **LCP, CLS, FCP, TTFB, TBT**, CrUX field summary, and top Lighthouse speed opportunities.
- **Agency Workflows & Exports:**
  - Live **Google Search (SERP) & Meta Social Share Preview**
  - **Ready-to-Paste Fix Snippets** inside failed/warning checks
  - **Before-vs-After Scan Comparison** across saved `localStorage` snapshots
  - **Markdown (`.md`)**, **JSON (`.json`)**, Clipboard copy, and **Print / Save PDF** (`@media print`)

---

## Architecture Overview

```text
src/
├── app/
│   ├── api/audit/route.ts              # Zod validation -> SSRF HTML & robots.txt fetch -> runAudit
│   ├── api/pagespeed/route.ts          # SSRF-validated async Google PSI v5 endpoint
│   ├── globals.css                     # Light/Dark WCAG AA tokens + @media print stylesheet
│   ├── layout.tsx                      # Plus Jakarta Sans, Inter, JetBrains Mono + theme bootstrap
│   └── page.tsx                        # Main workbench entry
├── components/
│   ├── AuditorWorkspace.tsx            # Top-level state machine + async PSI + comparison wiring
│   ├── ScanInputPanel.tsx              # ARIA URL vs HTML tabs, preset bar, PSI toggle
│   ├── ScoreDashboard.tsx              # 0–100 SVG meter, CWV threshold badges, 4 pillar cards
│   ├── SocialSerpPreview.tsx           # Live Google SERP & Meta OpenGraph preview cards
│   ├── CompareDiffView.tsx             # Before-vs-After score, check, and pixel delta view
│   ├── PixelInventoryTable.tsx         # Extracted pixels, Web Pixel context & event badges
│   ├── PillarFindingsList.tsx          # Filters, evidence & copyable Fix Snippets
│   ├── ExportToolbar.tsx               # Markdown, JSON, Clipboard & Print/PDF actions
│   ├── HistoryDrawer.tsx               # Accessible localStorage history & compare picker
│   └── ThemeToggle.tsx                 # Hydration-safe light/dark switch
├── lib/
│   ├── security/
│   │   ├── ip-validator.ts             # IPv4/IPv6 CIDR blocklist + ::ffff: / ::/96 / NAT64 checks
│   │   └── safe-fetch.ts               # Pinned-DNS HTTP(S) client for HTML & auxiliary text files
│   ├── auditor/
│   │   ├── extractors/                 # pixels.ts, shopify.ts, consent.ts, structured-data.ts, assets.ts
│   │   ├── pillars/                    # tracking.ts, compliance.ts, seo.ts, performance.ts
│   │   ├── scoring.ts                  # Category weights, check scoring, grade/verdict mapping
│   │   └── index.ts                    # runAudit() orchestrator
│   ├── integrations/pagespeed.ts       # Google PSI v5 client (18s timeout, CrUX, opportunities)
│   ├── presets/                        # 3 deterministic HTML demo fixtures
│   ├── export/                         # Markdown and JSON report formatters
│   ├── storage/history.ts              # Zod-validated localStorage history manager
│   └── validation/audit-request.ts     # Discriminated union Zod schemas
└── __tests__/                          # Vitest unit, security, route, and UI tests
```

---

## Local Development

### Prerequisites
- **Node.js** `24.15+` (tested on `v24.20.0`)
- **npm**

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure Google PageSpeed Insights API key for live Core Web Vitals
cp .env.example .env.local

# 3. Start local dev server
npm run dev
```

### Verification Commands

```bash
npm test          # Run Vitest suites (unit, SSRF security, API routes, & UI tests)
npm run typecheck # Run TypeScript strict typecheck (strict + noUncheckedIndexedAccess)
npm run lint      # Run ESLint (Next.js core-web-vitals + TypeScript rules)
npm run build     # Build production Next.js bundle
```
