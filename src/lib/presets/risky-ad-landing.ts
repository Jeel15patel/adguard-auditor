import type { AuditPreset } from '@/lib/types/audit';

export const RISKY_AD_LANDING_PRESET: AuditPreset = {
  id: 'risky-ad-landing',
  label: 'Policy-Risky Ad Funnel (High Risk)',
  shortLabel: 'Ad Landing Page (Issues)',
  description:
    'Fails compliance & tracking: prohibited cure claims, missing legal links, duplicate placeholder pixels, blocking scripts.',
  sourceLabel: 'miracle-drops-funnel.example.com/offer',
  expectedBand: '0–49 (Grade F)',
  html: `<!DOCTYPE html>
<html>
<head>
  <title>BUY</title>
  <meta name="robots" content="noindex, nofollow" />
  <script src="https://cdn.example.com/heavy-analytics.js"></script>
  <script src="https://cdn.example.com/popup-timer.js"></script>
  <script src="https://cdn.example.com/tracker-bundle.js"></script>
  <script>
    ga('create', 'UA-123456-1', 'auto');
    fbq('init', '123456789012345');
    fbq('init', '123456789012345');
    fbq('init', '123456789012345');
  </script>
</head>
<body>
  <div class="hero">
    <h2>MIRACLE CURE DROPS — 100% GUARANTEED CURE FOR DIABETES &amp; OVERNIGHT WEIGHT LOSS</h2>
    <p>Doctors hate this secret! Make $10,000 per week guaranteed with zero risk guaranteed.</p>
    <p>Hurry: only 1 left in stock — offer expires in 4 minutes!</p>
    <img src="/drop1.png" />
    <img src="/drop2.png" />
    <img src="/badge.png" />
    <form>
      <input type="email" placeholder="Enter email" />
      <button type="submit"></button>
    </form>
  </div>
  <div class="footer">
    <a href="#">Privacy</a>
  </div>
</body>
</html>`,
};
