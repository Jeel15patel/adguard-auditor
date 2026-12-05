import type { CheerioAPI } from 'cheerio';

import type { RobotsTxtSummary } from '@/lib/types/audit';

export interface AssetExtractionResult {
  blockingHeadScripts: string[];
  blockingStylesheets: string[];
  mixedContentUrls: string[];
  thirdPartyHosts: string[];
  isLikelySpaShell: boolean;
}

/**
 * Inspects asset loading patterns, mixed content, third-party script domains,
 * and empty client-side SPA shells.
 */
export function extractAssetSignals(
  $: CheerioAPI,
  pageUrl?: string
): AssetExtractionResult {
  const blockingHeadScripts: string[] = [];
  const blockingStylesheets: string[] = [];
  const mixedContentUrls: string[] = [];
  const thirdPartyHosts = new Set<string>();

  let pageHostname = '';
  let isHttpsPage = false;
  if (pageUrl) {
    try {
      const parsed = new URL(pageUrl);
      pageHostname = parsed.hostname.toLowerCase();
      isHttpsPage = parsed.protocol === 'https:';
    } catch {
      // Ignore non-URL source labels
    }
  }

  $('head script[src]').each((_idx, el) => {
    const src = ($(el).attr('src') ?? '').trim();
    const hasAsync = $(el).attr('async') !== undefined;
    const hasDefer = $(el).attr('defer') !== undefined;
    const isModule = ($(el).attr('type') ?? '').trim().toLowerCase() === 'module';
    if (!hasAsync && !hasDefer && !isModule) {
      blockingHeadScripts.push(`<script src="${src}">`);
    }
  });

  $('head link[rel="stylesheet" i][href]').each((_idx, el) => {
    const href = ($(el).attr('href') ?? '').trim();
    const media = ($(el).attr('media') ?? '').trim().toLowerCase();
    if (href && media !== 'print') {
      blockingStylesheets.push(href);
    }
  });

  const checkUrl = (rawUrl: string) => {
    if (!rawUrl) return;
    if (isHttpsPage && /^http:\/\//i.test(rawUrl)) {
      mixedContentUrls.push(rawUrl);
    }
    if (/^https?:\/\//i.test(rawUrl)) {
      try {
        const host = new URL(rawUrl).hostname.toLowerCase();
        if (host && host !== pageHostname) {
          thirdPartyHosts.add(host);
        }
      } catch {
        // Ignore malformed asset URL
      }
    }
  };

  $('script[src]').each((_idx, el) => checkUrl(($(el).attr('src') ?? '').trim()));
  $('link[rel="stylesheet" i][href]').each((_idx, el) =>
    checkUrl(($(el).attr('href') ?? '').trim())
  );
  $('img[src]').each((_idx, el) => checkUrl(($(el).attr('src') ?? '').trim()));

  // Detect empty SPA mount shells (#root, #__next, #app with minimal server HTML text)
  const clonedBody = $('body').clone();
  clonedBody.find('script, style, noscript').remove();
  const visibleBodyLen = clonedBody.text().replace(/\s+/g, ' ').trim().length;
  const hasSpaMount = $('#root, #__next, #app').length > 0;
  const scriptCount = $('script[src]').length;
  const isLikelySpaShell = hasSpaMount && visibleBodyLen < 80 && scriptCount >= 1;

  return {
    blockingHeadScripts,
    blockingStylesheets,
    mixedContentUrls,
    thirdPartyHosts: Array.from(thirdPartyHosts),
    isLikelySpaShell,
  };
}

/**
 * Evaluates robots.txt directives for ad-crawler blocks (AdsBot-Google,
 * facebookexternalhit / Facebot, or wildcard *) and detects Sitemap directives.
 */
export function analyzeRobotsTxt(
  statusCode: number,
  robotsText: string
): { summary: RobotsTxtSummary; sitemapDetected: boolean } {
  if (statusCode === 404) {
    return {
      summary: {
        status: 'missing',
        details: 'No /robots.txt file found (HTTP 404). Crawlers default to allowed.',
      },
      sitemapDetected: false,
    };
  }
  if (statusCode >= 400 || !robotsText.trim()) {
    return {
      summary: {
        status: 'error',
        details: `Unable to read /robots.txt (HTTP ${statusCode}).`,
      },
      sitemapDetected: false,
    };
  }

  let currentAgents: string[] = [];
  let blockedAll = false;
  let blockedAdsBot = false;
  let blockedFacebook = false;
  let sitemapDetected = false;

  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      currentAgents = [];
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      currentAgents.push(value.toLowerCase());
    } else if (directive === 'sitemap' && value) {
      sitemapDetected = true;
    } else if (directive === 'disallow' && value === '/') {
      if (currentAgents.includes('*')) blockedAll = true;
      if (currentAgents.some((ua) => ua.includes('adsbot-google'))) {
        blockedAdsBot = true;
      }
      if (
        currentAgents.some(
          (ua) => ua.includes('facebookexternalhit') || ua.includes('facebot')
        )
      ) {
        blockedFacebook = true;
      }
    }
  }

  if (blockedAdsBot) {
    return {
      summary: {
        status: 'blocked_adsbot',
        details: 'robots.txt explicitly disallows AdsBot-Google (Disallow: /).',
      },
      sitemapDetected,
    };
  }
  if (blockedFacebook) {
    return {
      summary: {
        status: 'blocked_facebook',
        details: 'robots.txt explicitly disallows Meta/Facebook crawler (Disallow: /).',
      },
      sitemapDetected,
    };
  }
  if (blockedAll) {
    return {
      summary: {
        status: 'blocked_all',
        details: 'robots.txt disallows all crawlers (User-agent: * / Disallow: /).',
      },
      sitemapDetected,
    };
  }

  return {
    summary: {
      status: 'allowed',
      details: 'robots.txt permits AdsBot-Google and Meta crawler access.',
    },
    sitemapDetected,
  };
}
