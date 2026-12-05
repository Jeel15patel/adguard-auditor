# AdGuard Auditor

**Landing Page, Shopify & Ad-Compliance Pixel Auditor** built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS**, **Cheerio**, **Zod**, and **Vitest**.

AdGuard Auditor inspects live landing pages or raw Shopify Liquid / HTML markup and scores ad readiness across four weighted pillars (**Tracking & Pixels**, **Ad Compliance & Trust**, **Mobile, SEO & OpenGraph**, and **Performance & A11y Hints**), surfacing concrete HTML evidence and actionable fixes before paid media budgets go live.

---

## Key Features

- **Dual Scan Modes (`POST /api/audit`)**
  - **Live URL Scan:** Fetches external HTML through an SSRF-hardened fetcher (`safeFetchHtml`) with pinned DNS socket resolution, redirect-hop validation, content-type enforcement, and zip-bomb payload caps.
  - **HTML / Shopify Liquid Snippet Scan:** Deterministic zero-network parsing for pre-launch Shopify templates or bot-protected pages.
- **3 Built-In Demo Presets:** One-click inspection for a healthy Shopify DTC storefront (`Grade A`), a policy-risky ad funnel (`Grade F`), and a partial-tracking SaaS page (`Grade C/D`).
- **Pixel & Storefront Extractor:** Detects and validates **Shopify** (`Shopify.shop`, `cdn.shopify.com`, Web Pixels), **GA4 (`G-*`)**, **Google Tag Manager (`GTM-*`)**, **Meta Pixel (`fbq`)**, **Google Ads (`AW-*`)**, **TikTok (`ttq`)**, and deprecated **Universal Analytics (`UA-*`)**, flagging placeholders, malformed IDs, and duplicate JS initializations.
- **4-Pillar Deterministic Scoring (0–100):**
  - `Tracking & Pixels` (**30%**) — Analytics setup, conversion pixels, valid IDs, duplicate-init guard, legacy UA check, `<noscript>` / Shopify Web Pixel context.
  - `Ad Compliance & Trust` (**30%**) — Clickable Privacy Policy, Terms of Service, Refund/Shipping Policy, verifiable Contact info, prohibited medical/income/urgency copy detection, Consent Mode v2 / CMP disclosure.
  - `Mobile, SEO & OpenGraph` (**20%**) — Viewport meta, `<title>`, meta description, single `<h1>`, canonical URL, OpenGraph preview tags, indexability (`robots`).
  - `Performance & A11y Hints` (**20%**) — `<html lang>`, image `alt` coverage, non-blocking `<head>` scripts, explicit image `width`/`height` (CLS prevention), labeled interactive controls, `<main>` landmark & DOM weight.
- **Optional Live Core Web Vitals:** Integrates Google **PageSpeed Insights v5** when `PAGESPEED_API_KEY` is configured and skips gracefully when omitted.
- **Export & Local History:** Export reports as **Markdown (`.md`)** or **JSON (`.json`)**, copy reports to clipboard, and browse up to 20 recent audits persisted locally in `localStorage`.

---

## Architecture Overview

```text
src/
├── app/
│   ├── api/audit/route.ts              # Zod validation -> SSRF fetch -> runAudit -> optional PSI
│   ├── globals.css                     # Light/Dark WCAG AA semantic design tokens
│   ├── layout.tsx                      # Plus Jakarta Sans, Inter, JetBrains Mono + theme bootstrap
│   └── page.tsx                        # Main workbench entry
├── components/
│   ├── AuditorWorkspace.tsx            # Top-level state machine (Empty/Loading/Error/Ideal/Partial)
│   ├── ScanInputPanel.tsx              # ARIA URL vs HTML tabs, preset bar, PSI toggle
│   ├── ScoreDashboard.tsx              # 0–100 SVG meter, PSI strip, 4 filterable pillar cards
│   ├── PixelInventoryTable.tsx         # Extracted pixel identifiers, status badges, evidence
│   ├── PillarFindingsList.tsx          # Severity/category/search filters & evidence accordions
│   ├── ExportToolbar.tsx               # Markdown & JSON report exporters
│   ├── HistoryDrawer.tsx               # Accessible localStorage history dialog
│   └── ThemeToggle.tsx                 # Hydration-safe light/dark switch
├── lib/
│   ├── security/
│   │   ├── ip-validator.ts             # IPv4/IPv6 CIDR blocklist + ::ffff: IPv4-mapped unwrap
│   │   └── safe-fetch.ts               # Pinned-DNS HTTP(S) client, redirect guard, stream byte caps
│   ├── auditor/
│   │   ├── extractors/pixels.ts        # Pixel & Shopify extraction + JS-init deduplication
│   │   ├── pillars/                    # tracking.ts, compliance.ts, seo.ts, performance.ts
│   │   ├── scoring.ts                  # Category weights, check scoring, grade/verdict mapping
│   │   └── index.ts                    # runAudit() orchestrator
│   ├── integrations/pagespeed.ts       # Optional Google PSI v5 client (6s timeout)
│   ├── presets/                        # 3 deterministic HTML demo fixtures
│   ├── export/                         # Markdown and JSON report formatters
│   ├── storage/history.ts              # Zod-validated localStorage history manager
│   └── validation/audit-request.ts     # Discriminated union Zod schemas
└── __tests__/                          # Vitest unit, security, route, and UI tests
```

---

## Engineering Trade-Offs & Pitfalls Addressed

1. **SSRF TOCTOU (DNS Rebinding) Prevention:** Instead of calling `dns.lookup()` separately before `fetch()`, `safeFetchHtml` pins the validated IP directly into a custom `lookup` callback passed to `node:http` / `node:https` (handling both `{ all: true }` and single-address callbacks in Node 24), while preserving TLS `servername` (SNI) and `Host` headers. Every redirect hop (`301/302/303/307/308`) re-runs the full URL, hostname, and DNS validation pipeline.
2. **Accurate Duplicate-Pixel Detection:** A standard Meta Pixel or GTM installation includes both a `<script>` initializer and a `<noscript>` fallback (`<iframe>` or `<img>`). The extractor tracks `occurrences` separately from `jsInitCount` so valid `<noscript>` fallbacks are rewarded without falsely triggering duplicate-initialization warnings.
3. **Deterministic Scoring Independent of External APIs:** Google PageSpeed Insights is optional and supplemental—live CWV metrics are displayed alongside results when `PAGESPEED_API_KEY` is configured, without altering the 0–100 HTML compliance score.
4. **Zero-Database Vercel Deployment:** Recent audit snapshots live in Zod-validated `localStorage` (`adguard.history.v1`), keeping deployment single-click with zero external infrastructure required.

---

## Local Development

### Prerequisites
- **Node.js** `24.15+` (tested on `v24.20.0`)
- **npm**

### Setup & Commands

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure Google PageSpeed Insights API key
cp .env.example .env.local

# 3. Start local dev server
npm run dev
```

### Verification Commands

```bash
npm test          # Run all 9 Vitest suites (28 unit, security, API & UI tests)
npm run typecheck # Run TypeScript strict typecheck (strict + noUncheckedIndexedAccess)
npm run lint      # Run ESLint (Next.js core-web-vitals + TypeScript rules)
npm run build     # Build production Next.js bundle
```
