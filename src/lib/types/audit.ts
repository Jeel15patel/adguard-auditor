export type AuditMode = 'url' | 'html';

export type AuditCategoryId = 'tracking' | 'compliance' | 'seo' | 'performance';

export type AuditCheckStatus = 'pass' | 'warn' | 'fail';

export type AuditGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export type AuditVerdict = 'ad-ready' | 'needs-attention' | 'high-risk';

export type PixelVendor =
  | 'shopify'
  | 'ga4'
  | 'ua'
  | 'gtm'
  | 'meta'
  | 'google_ads'
  | 'tiktok'
  | 'pinterest'
  | 'snapchat'
  | 'linkedin'
  | 'bing'
  | 'reddit';

export type PixelValidationStatus = 'valid' | 'placeholder' | 'malformed' | 'legacy';

export type PixelDetectionMethod =
  | 'script_src'
  | 'inline_script'
  | 'meta_tag'
  | 'noscript'
  | 'shopify_global';

export type PixelSourceContext =
  | 'theme'
  | 'shopify_web_pixel'
  | 'gtm'
  | 'third_party_app';

export interface AuditOptions {
  includePageSpeed?: boolean;
  presetId?: string;
}

export type AuditRequest =
  | {
      mode: 'url';
      url: string;
      options?: AuditOptions;
    }
  | {
      mode: 'html';
      html: string;
      sourceLabel?: string;
      options?: Omit<AuditOptions, 'includePageSpeed'>;
    };

export interface DetectedPixel {
  vendor: PixelVendor;
  id: string;
  status: PixelValidationStatus;
  detectionMethod: PixelDetectionMethod;
  occurrences: number;
  jsInitCount: number;
  evidence: string;
  events?: string[];
  sourceContext?: PixelSourceContext;
}

export interface FixSnippet {
  label: string;
  language: 'html' | 'liquid' | 'js' | 'json';
  code: string;
}

export interface AuditCheck {
  id: string;
  category: AuditCategoryId;
  title: string;
  status: AuditCheckStatus;
  maxPoints: number;
  earnedPoints: number;
  summary: string;
  evidence: string[];
  remediation: string;
  fixSnippet?: FixSnippet;
}

export interface CategoryScore {
  id: AuditCategoryId;
  label: string;
  weight: number;
  score: number;
  earnedPoints: number;
  maxPoints: number;
  weightedContribution: number;
  counts: {
    pass: number;
    warn: number;
    fail: number;
  };
  checks: AuditCheck[];
}

export interface PageSpeedOpportunity {
  id: string;
  title: string;
  savingsMs?: number;
}

export interface PageSpeedInsightsResult {
  status: 'ok' | 'skipped' | 'error';
  reason?: string;
  performanceScore?: number;
  accessibilityScore?: number;
  seoScore?: number;
  lcpMs?: number;
  cls?: number;
  inpMs?: number;
  fcpMs?: number;
  ttfbMs?: number;
  tbtMs?: number;
  speedIndexMs?: number;
  totalByteWeight?: number;
  cruxOverall?: 'FAST' | 'AVERAGE' | 'SLOW';
  opportunities?: PageSpeedOpportunity[];
}

export interface SecurityHeadersSummary {
  hsts: boolean;
  referrerPolicy?: string;
  xRobotsTag?: string;
  contentSecurityPolicy?: boolean;
}

export interface RobotsTxtSummary {
  status:
    | 'allowed'
    | 'blocked_adsbot'
    | 'blocked_facebook'
    | 'blocked_all'
    | 'missing'
    | 'error';
  details?: string;
}

export interface SeoPreviewMetadata {
  title: string;
  description: string;
  url: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  siteName?: string;
}

export interface AuditMetadata {
  auditedAt: string;
  durationMs: number;
  engineVersion: string;
  target: string;
  finalUrl?: string;
  redirectCount?: number;
  redirectChain?: string[];
  httpStatus?: number;
  htmlBytes: number;
  isShopifyDetected: boolean;
  isPasswordProtected?: boolean;
  isLikelySpaShell?: boolean;
  liquidTemplatesDetected?: boolean;
  structuredDataTypes?: string[];
  securityHeaders?: SecurityHeadersSummary;
  robotsTxt?: RobotsTxtSummary;
  sitemapDetected?: boolean;
  seoPreview?: SeoPreviewMetadata;
  presetId?: string;
}

export interface AuditResult {
  id: string;
  schemaVersion: '1.0';
  mode: AuditMode;
  overallScore: number;
  grade: AuditGrade;
  verdict: AuditVerdict;
  categories: Record<AuditCategoryId, CategoryScore>;
  pixels: DetectedPixel[];
  pageSpeed: PageSpeedInsightsResult;
  metadata: AuditMetadata;
}

export type AuditErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_URL'
  | 'SSRF_BLOCKED'
  | 'TOO_MANY_REDIRECTS'
  | 'FETCH_TIMEOUT'
  | 'UPSTREAM_HTTP_ERROR'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'NETWORK_ERROR'
  | 'INTERNAL_ERROR';

export interface AuditError {
  code: AuditErrorCode;
  message: string;
  httpStatus: number;
  details?: {
    fieldErrors?: Record<string, string[]>;
    url?: string;
    contentType?: string;
    maxBytes?: number;
    actualBytes?: number;
    upstreamStatus?: number;
    hopCount?: number;
  };
}

export type AuditApiResponse =
  | { ok: true; data: AuditResult }
  | { ok: false; error: AuditError };

export type PageSpeedApiResponse =
  | { ok: true; data: PageSpeedInsightsResult }
  | { ok: false; error: AuditError };

export interface AuditPreset {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  sourceLabel: string;
  expectedBand: string;
  html: string;
}
