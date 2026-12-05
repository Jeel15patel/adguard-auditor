import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

import { extractPixels } from '@/lib/auditor/extractors/pixels';
import { evaluateCompliancePillar } from '@/lib/auditor/pillars/compliance';
import { evaluatePerformancePillar } from '@/lib/auditor/pillars/performance';
import { evaluateSeoPillar } from '@/lib/auditor/pillars/seo';
import { evaluateTrackingPillar } from '@/lib/auditor/pillars/tracking';

function sumMaxPoints(checks: Array<{ maxPoints: number }>): number {
  return checks.reduce((sum, c) => sum + c.maxPoints, 0);
}

describe('audit pillars', () => {
  it('each pillar maxPoints sums strictly to 100', () => {
    const $ = cheerio.load('<html><body><main><h1>Hello</h1></main></body></html>');
    const extraction = extractPixels($);
    expect(sumMaxPoints(evaluateTrackingPillar(extraction))).toBe(100);
    expect(sumMaxPoints(evaluateCompliancePillar($, false))).toBe(100);
    expect(sumMaxPoints(evaluateSeoPillar($))).toBe(100);
    expect(sumMaxPoints(evaluatePerformancePillar($))).toBe(100);
  });

  it('flags non-clickable "#" privacy links and prohibited medical claims in compliance pillar', () => {
    const html = `
      <html>
        <body>
          <p>Our 100% guaranteed cure for diabetes works overnight!</p>
          <a href="#">Privacy Policy</a>
        </body>
      </html>
    `;
    const checks = evaluateCompliancePillar(cheerio.load(html), true);
    const privacy = checks.find((c) => c.id === 'compliance.privacy_policy');
    const claims = checks.find((c) => c.id === 'compliance.no_prohibited_claims');
    const consent = checks.find((c) => c.id === 'compliance.consent_disclosure');

    expect(privacy?.status).toBe('warn');
    expect(claims?.status).toBe('fail');
    expect(claims?.evidence[0]).toContain('Guaranteed medical cure');
    expect(consent?.status).toBe('fail');
  });

  it('flags noindex, zoom-locked viewport, blocking head scripts, and unlabeled controls', () => {
    const html = `
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
          <meta name="robots" content="noindex" />
          <script src="https://cdn.example.com/a.js"></script>
          <script src="https://cdn.example.com/b.js"></script>
          <script src="https://cdn.example.com/c.js"></script>
        </head>
        <body>
          <img src="/hero.jpg" />
          <button></button>
          <input type="email" />
        </body>
      </html>
    `;
    const $ = cheerio.load(html);
    const seoChecks = evaluateSeoPillar($);
    const perfChecks = evaluatePerformancePillar($);

    expect(seoChecks.find((c) => c.id === 'seo.viewport_meta')?.status).toBe('warn');
    expect(seoChecks.find((c) => c.id === 'seo.indexability')?.status).toBe('fail');

    expect(perfChecks.find((c) => c.id === 'performance.html_lang')?.status).toBe('fail');
    expect(perfChecks.find((c) => c.id === 'performance.image_alt_text')?.status).toBe('fail');
    expect(perfChecks.find((c) => c.id === 'performance.render_blocking_scripts')?.status).toBe('fail');
    expect(perfChecks.find((c) => c.id === 'performance.accessible_controls')?.status).toBe('warn');
  });

  it('handles special characters in input id without selector crash and allows maximum-scale=1.5', () => {
    const html = `
      <html lang="en">
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1.5" />
          <title>Privacy Policy Guide</title>
        </head>
        <body>
          <main>
            <h1>Welcome</h1>
            <label for="foo\\">Email</label>
            <input id="foo\\" type="email" />
          </main>
        </body>
      </html>
    `;
    const $ = cheerio.load(html);
    const seoChecks = evaluateSeoPillar($);
    const perfChecks = evaluatePerformancePillar($);
    const complianceChecks = evaluateCompliancePillar($, false);

    expect(seoChecks.find((c) => c.id === 'seo.viewport_meta')?.status).toBe('pass');
    expect(perfChecks.find((c) => c.id === 'performance.accessible_controls')?.status).toBe('pass');
    expect(complianceChecks.find((c) => c.id === 'compliance.privacy_policy')?.status).toBe('fail');
  });
});
