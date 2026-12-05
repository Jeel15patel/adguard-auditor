'use client';

import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

import type { DetectedPixel, PixelVendor } from '@/lib/types/audit';

interface PixelInventoryTableProps {
  pixels: DetectedPixel[];
}

const VENDOR_LABELS: Record<PixelVendor, string> = {
  shopify: 'Shopify Storefront',
  ga4: 'Google Analytics 4',
  ua: 'Universal Analytics',
  gtm: 'Google Tag Manager',
  meta: 'Meta Pixel',
  google_ads: 'Google Ads',
  tiktok: 'TikTok Pixel',
  pinterest: 'Pinterest Tag',
  snapchat: 'Snap Pixel',
  linkedin: 'LinkedIn Insight',
  bing: 'Microsoft UET',
  reddit: 'Reddit Pixel',
};

function renderPixelStatusBadge(pixel: DetectedPixel) {
  if (pixel.status === 'valid') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--status-pass-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-pass-fg)]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Valid
      </span>
    );
  }
  if (pixel.status === 'legacy' || pixel.status === 'placeholder') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-warn-fg)]">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        {pixel.status === 'legacy' ? 'Legacy' : 'Placeholder'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--status-fail-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-fail-fg)]">
      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
      Malformed
    </span>
  );
}

export function PixelInventoryTable({ pixels }: PixelInventoryTableProps) {
  return (
    <section
      aria-labelledby="pixel-inventory-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="pixel-inventory-heading"
            className="font-display text-base font-semibold text-[var(--text-primary)]"
          >
            Detected Pixels &amp; Platform Inventory
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Identifiers extracted from scripts, inline tags, and noscript fallbacks.
          </p>
        </div>
        <span className="font-mono-code rounded-md bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] tabular-nums">
          {pixels.length} {pixels.length === 1 ? 'signal' : 'signals'}
        </span>
      </div>

      {pixels.length === 0 ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-[var(--status-warn-fg)]/25 bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">0 Pixels Detected</p>
            <p className="mt-0.5">
              No GA4, GTM, Meta Pixel, Google Ads, TikTok, or Shopify runtime signals were found in the HTML markup.
              If pixels load dynamically after consent or hydration, check with Live URL or paste the rendered head markup.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Quick Scannable Chips */}
          <div className="mb-4 flex flex-wrap gap-2">
            {pixels.map((pixel) => (
              <span
                key={`${pixel.vendor}-${pixel.id}`}
                className="font-mono-code inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
              >
                <span className="font-sans font-medium text-[var(--text-secondary)]">
                  {VENDOR_LABELS[pixel.vendor]}
                </span>
                <span aria-hidden="true">·</span>
                <span className="break-all font-medium">{pixel.id}</span>
              </span>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Vendor
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Identifier
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Source
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                    Inits / Hits
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Evidence
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {pixels.map((pixel) => (
                  <tr
                    key={`row-${pixel.vendor}-${pixel.id}`}
                    className="hover:bg-[var(--bg-surface-muted)]/50"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[var(--text-primary)]">
                      <div>{VENDOR_LABELS[pixel.vendor]}</div>
                      {pixel.sourceContext === 'shopify_web_pixel' && (
                        <span className="mt-0.5 inline-block rounded bg-[var(--status-pass-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-pass-fg)]">
                          Shopify Web Pixel
                        </span>
                      )}
                    </td>
                    <td className="font-mono-code px-3 py-2.5 font-medium text-[var(--text-primary)]">
                      <div>{pixel.id}</div>
                      {pixel.events && pixel.events.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {pixel.events.slice(0, 4).map((ev) => (
                            <span
                              key={ev}
                              className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
                            >
                              {ev}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {renderPixelStatusBadge(pixel)}
                    </td>
                    <td className="font-mono-code whitespace-nowrap px-3 py-2.5 text-[var(--text-secondary)]">
                      {pixel.detectionMethod}
                    </td>
                    <td className="font-mono-code whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--text-primary)]">
                      {pixel.jsInitCount} / {pixel.occurrences}
                    </td>
                    <td className="font-mono-code max-w-[260px] truncate px-3 py-2.5 text-[var(--text-secondary)]">
                      <code title={pixel.evidence}>{pixel.evidence}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
