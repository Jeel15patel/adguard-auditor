import type { CheerioAPI } from 'cheerio';

import type { SeoPreviewMetadata } from '@/lib/types/audit';

export interface ProductSchemaParity {
  hasProductSchema: boolean;
  hasPrice: boolean;
  hasCurrency: boolean;
  hasAvailability: boolean;
  hasImage: boolean;
  missingFields: string[];
}

export interface StructuredDataExtractionResult {
  structuredDataTypes: string[];
  productParity: ProductSchemaParity;
  twitterTagsPresent: number;
  hasCanonicalUtmPollution: boolean;
  canonicalHref: string;
  seoPreview: SeoPreviewMetadata;
}

function collectJsonLdNodes(input: unknown, nodes: Record<string, unknown>[]) {
  if (!input) return;
  if (Array.isArray(input)) {
    for (const item of input) {
      collectJsonLdNodes(item, nodes);
    }
    return;
  }
  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (obj['@type']) {
      nodes.push(obj);
    }
    if (Array.isArray(obj['@graph'])) {
      collectJsonLdNodes(obj['@graph'], nodes);
    }
  }
}

function extractOfferObject(
  offers: unknown
): Record<string, unknown> | undefined {
  if (Array.isArray(offers)) {
    return offers.find(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object')
    );
  }
  if (offers && typeof offers === 'object') {
    return offers as Record<string, unknown>;
  }
  return undefined;
}

/**
 * Extracts JSON-LD structured data (including Merchant Center Product/Offer
 * parity), canonical UTM hygiene, Twitter Cards, and SERP/Social preview data.
 */
export function extractStructuredData(
  $: CheerioAPI,
  pageUrl: string
): StructuredDataExtractionResult {
  const types = new Set<string>();
  const nodes: Record<string, unknown>[] = [];

  $('script[type="application/ld+json" i]').each((_idx, el) => {
    const raw = $(el).html() ?? '';
    if (!raw.trim()) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      collectJsonLdNodes(parsed, nodes);
    } catch {
      // Ignore malformed JSON-LD blocks gracefully
    }
  });

  for (const node of nodes) {
    const rawType = node['@type'];
    if (typeof rawType === 'string' && rawType.trim()) {
      types.add(rawType.trim());
    } else if (Array.isArray(rawType)) {
      for (const t of rawType) {
        if (typeof t === 'string' && t.trim()) {
          types.add(t.trim());
        }
      }
    }
  }

  const productNode = nodes.find((n) => {
    const t = n['@type'];
    return (
      t === 'Product' ||
      (Array.isArray(t) && t.includes('Product'))
    );
  });

  let productParity: ProductSchemaParity = {
    hasProductSchema: false,
    hasPrice: false,
    hasCurrency: false,
    hasAvailability: false,
    hasImage: false,
    missingFields: [],
  };

  if (productNode) {
    const offer = extractOfferObject(productNode.offers);
    const hasPrice = Boolean(
      offer?.price !== undefined && String(offer.price).trim() !== ''
    ) || Boolean(offer?.lowPrice !== undefined);
    const hasCurrency = Boolean(
      typeof offer?.priceCurrency === 'string' && offer.priceCurrency.trim() !== ''
    );
    const hasAvailability = Boolean(
      typeof offer?.availability === 'string' && offer.availability.trim() !== ''
    );
    const hasImage = Boolean(productNode.image);
    const missingFields: string[] = [];
    if (!hasPrice) missingFields.push('offers.price');
    if (!hasCurrency) missingFields.push('offers.priceCurrency');
    if (!hasAvailability) missingFields.push('offers.availability');
    if (!hasImage) missingFields.push('image');

    productParity = {
      hasProductSchema: true,
      hasPrice,
      hasCurrency,
      hasAvailability,
      hasImage,
      missingFields,
    };
  }

  const canonicalHref = (
    $('link[rel="canonical" i]').first().attr('href') ?? ''
  ).trim();
  const hasCanonicalUtmPollution =
    canonicalHref !== '' &&
    /[?&](?:utm_(?:source|medium|campaign|term|content)|fbclid|gclid|ttclid)=/i.test(
      canonicalHref
    );

  const twitterTags = [
    $('meta[name="twitter:card" i]').attr('content'),
    $('meta[name="twitter:title" i]').attr('content'),
    $('meta[name="twitter:description" i]').attr('content'),
  ].filter((v) => Boolean(v && v.trim()));

  const title = $('head title').first().text().replace(/\s+/g, ' ').trim();
  const description = (
    $('meta[name="description" i]').first().attr('content') ?? ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const ogTitle = ($('meta[property="og:title" i]').attr('content') ?? '').trim() || undefined;
  const ogDescription =
    ($('meta[property="og:description" i]').attr('content') ?? '').trim() || undefined;
  const ogImage = ($('meta[property="og:image" i]').attr('content') ?? '').trim() || undefined;
  const siteName =
    ($('meta[property="og:site_name" i]').attr('content') ?? '').trim() || undefined;

  return {
    structuredDataTypes: Array.from(types),
    productParity,
    twitterTagsPresent: twitterTags.length,
    hasCanonicalUtmPollution,
    canonicalHref,
    seoPreview: {
      title: title || ogTitle || 'Untitled Landing Page',
      description:
        description ||
        ogDescription ||
        'No meta description configured on this page.',
      url: canonicalHref || pageUrl,
      ogTitle,
      ogDescription,
      ogImage,
      siteName,
    },
  };
}
