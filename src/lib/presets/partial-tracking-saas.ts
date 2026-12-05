import type { AuditPreset } from '@/lib/types/audit';

export const PARTIAL_TRACKING_SAAS_PRESET: AuditPreset = {
  id: 'partial-tracking-saas',
  label: 'Partial-Tracking SaaS Page (Needs Attention)',
  shortLabel: 'SaaS Page (Partial)',
  description:
    'Has GTM and Privacy Policy, but ships a placeholder GA4 ID, lacks ad pixels/consent banner, and misses OG image & refund policy.',
  sourceLabel: 'pulseflow-saas.example.com/demo',
  expectedBand: '55–79 (Grade C/D)',
  html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PulseFlow — Workflow Automation for Growth Teams</title>
  <meta name="description" content="Automate campaign reporting and client approvals in minutes with PulseFlow workspace templates." />
  <meta property="og:title" content="PulseFlow — Workflow Automation" />
  <script src="https://cdn.example.com/widget-sync.js"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('config', 'G-XXXXXXXXXX');
    (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});})(window,document,'script','dataLayer','GTM-SAAS42X');
  </script>
</head>
<body>
  <main>
    <h1>Automate Client Reporting Without Spreadsheets</h1>
    <p>Connect Meta Ads, Google Ads, and CRM milestones in a single client-ready portal.</p>
    <img src="/dashboard-preview.webp" alt="PulseFlow analytics dashboard preview" />
    <form>
      <label for="work-email">Work email</label>
      <input id="work-email" type="email" placeholder="you@company.com" />
      <button type="submit">Request Demo</button>
    </form>
  </main>
  <footer>
    <a href="/privacy-policy">Privacy Policy</a>
    <a href="/contact">Contact Us</a>
  </footer>
</body>
</html>`,
};
