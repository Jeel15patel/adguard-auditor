'use client';

import { Globe, ImageOff, Share2 } from 'lucide-react';
import { useState } from 'react';

import type { SeoPreviewMetadata } from '@/lib/types/audit';

interface SocialSerpPreviewProps {
  preview: SeoPreviewMetadata;
  structuredDataTypes?: string[];
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return rawUrl.split('/')[0] ?? 'example.com';
  }
}

export function SocialSerpPreview({
  preview,
  structuredDataTypes,
}: SocialSerpPreviewProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const ogImage = preview.ogImage;
  const canShowImage =
    Boolean(ogImage) &&
    /^https?:\/\//i.test(ogImage ?? '') &&
    failedImageUrl !== ogImage;

  const domain = getHostname(preview.url);
  const socialTitle = preview.ogTitle || preview.title;
  const socialDesc = preview.ogDescription || preview.description;

  return (
    <section
      aria-labelledby="serp-og-preview-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="serp-og-preview-heading"
            className="font-display text-base font-semibold text-[var(--text-primary)]"
          >
            Google Search &amp; Meta Social Card Preview
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Live rendering of extracted title, meta description, canonical URL, and OpenGraph tags.
          </p>
        </div>

        {structuredDataTypes && structuredDataTypes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {structuredDataTypes.map((typeName) => (
              <span
                key={typeName}
                className="font-mono-code rounded-md bg-[var(--status-pass-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-pass-fg)]"
              >
                Schema: {typeName}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Google Search SERP Snippet */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            Google Search Preview
          </div>
          <div className="space-y-1">
            <p className="font-mono-code truncate text-xs text-[var(--text-secondary)]">
              {preview.url}
            </p>
            <p className="line-clamp-1 text-base font-semibold text-[var(--accent-link)]">
              {preview.title}
            </p>
            <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {preview.description}
            </p>
          </div>
        </div>

        {/* Meta / OpenGraph Link Card */}
        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Meta / OpenGraph Share Preview
          </div>

          <div className="flex flex-col sm:flex-row">
            <div className="flex h-28 w-full shrink-0 items-center justify-center bg-[var(--bg-surface-muted)] sm:w-44">
              {canShowImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={ogImage}
                  alt={socialTitle}
                  onError={() => setFailedImageUrl(ogImage ?? null)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1 px-3 text-center text-[11px] text-[var(--text-secondary)]">
                  <ImageOff className="h-5 w-5" aria-hidden="true" />
                  <span>{ogImage ? 'Preview image blocked or relative' : 'No og:image set'}</span>
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1 p-3">
              <p className="font-mono-code truncate text-[11px] uppercase text-[var(--text-secondary)]">
                {preview.siteName || domain}
              </p>
              <p className="line-clamp-2 text-sm font-semibold text-[var(--text-primary)]">
                {socialTitle}
              </p>
              <p className="line-clamp-2 text-xs text-[var(--text-secondary)]">
                {socialDesc}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
