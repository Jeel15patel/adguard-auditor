import { z } from 'zod';

export const MAX_HTML_BYTES = 2_097_152; // 2 MiB

const AuditOptionsSchema = z.object({
  includePageSpeed: z.boolean().optional(),
  presetId: z.string().trim().min(1).max(64).optional(),
});

const UrlAuditRequestSchema = z.object({
  mode: z.literal('url'),
  url: z
    .string({ error: 'URL is required.' })
    .trim()
    .min(1, 'URL is required.')
    .max(2048, 'URL must not exceed 2,048 characters.'),
  options: AuditOptionsSchema.optional(),
});

const HtmlAuditRequestSchema = z.object({
  mode: z.literal('html'),
  html: z
    .string({ error: 'HTML markup is required.' })
    .refine((value) => value.trim().length > 0, {
      message: 'HTML markup cannot be empty.',
    })
    .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_HTML_BYTES, {
      message: `HTML payload exceeds maximum allowed size of ${MAX_HTML_BYTES} bytes.`,
    }),
  sourceLabel: z.string().trim().min(1).max(160).optional(),
  options: AuditOptionsSchema.omit({ includePageSpeed: true }).optional(),
});

export const AuditRequestSchema = z.discriminatedUnion('mode', [
  UrlAuditRequestSchema,
  HtmlAuditRequestSchema,
]);

export const PageSpeedRequestSchema = z.object({
  url: z
    .string({ error: 'URL is required.' })
    .trim()
    .min(1, 'URL is required.')
    .max(2048, 'URL must not exceed 2,048 characters.'),
});

const DetectedPixelSchema = z.object({
  vendor: z.enum([
    'shopify',
    'ga4',
    'ua',
    'gtm',
    'meta',
    'google_ads',
    'tiktok',
    'pinterest',
    'snapchat',
    'linkedin',
    'bing',
    'reddit',
  ]),
  id: z.string(),
  status: z.enum(['valid', 'placeholder', 'malformed', 'legacy']),
  detectionMethod: z.enum([
    'script_src',
    'inline_script',
    'meta_tag',
    'noscript',
    'shopify_global',
  ]),
  occurrences: z.number().int().nonnegative(),
  jsInitCount: z.number().int().nonnegative(),
  evidence: z.string(),
  events: z.array(z.string()).optional(),
  sourceContext: z
    .enum(['theme', 'shopify_web_pixel', 'gtm', 'third_party_app'])
    .optional(),
});

const FixSnippetSchema = z.object({
  label: z.string(),
  language: z.enum(['html', 'liquid', 'js', 'json']),
  code: z.string(),
});

const AuditCheckSchema = z.object({
  id: z.string(),
  category: z.enum(['tracking', 'compliance', 'seo', 'performance']),
  title: z.string(),
  status: z.enum(['pass', 'warn', 'fail']),
  maxPoints: z.number().nonnegative(),
  earnedPoints: z.number().nonnegative(),
  summary: z.string(),
  evidence: z.array(z.string()),
  remediation: z.string(),
  fixSnippet: FixSnippetSchema.optional(),
});

const CategoryScoreSchema = z.object({
  id: z.enum(['tracking', 'compliance', 'seo', 'performance']),
  label: z.string(),
  weight: z.number(),
  score: z.number(),
  earnedPoints: z.number(),
  maxPoints: z.number(),
  weightedContribution: z.number(),
  counts: z.object({
    pass: z.number().int().nonnegative(),
    warn: z.number().int().nonnegative(),
    fail: z.number().int().nonnegative(),
  }),
  checks: z.array(AuditCheckSchema),
});

export const AuditResultSchema = z.object({
  id: z.string(),
  schemaVersion: z.literal('1.0'),
  mode: z.enum(['url', 'html']),
  overallScore: z.number().int().min(0).max(100),
  grade: z.enum(['A', 'B', 'C', 'D', 'F']),
  verdict: z.enum(['ad-ready', 'needs-attention', 'high-risk']),
  categories: z.object({
    tracking: CategoryScoreSchema,
    compliance: CategoryScoreSchema,
    seo: CategoryScoreSchema,
    performance: CategoryScoreSchema,
  }),
  pixels: z.array(DetectedPixelSchema),
  pageSpeed: z.object({
    status: z.enum(['ok', 'skipped', 'error']),
    reason: z.string().optional(),
    performanceScore: z.number().optional(),
    accessibilityScore: z.number().optional(),
    seoScore: z.number().optional(),
    lcpMs: z.number().optional(),
    cls: z.number().optional(),
    inpMs: z.number().optional(),
    fcpMs: z.number().optional(),
    ttfbMs: z.number().optional(),
    tbtMs: z.number().optional(),
    speedIndexMs: z.number().optional(),
    totalByteWeight: z.number().optional(),
    cruxOverall: z.enum(['FAST', 'AVERAGE', 'SLOW']).optional(),
    opportunities: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          savingsMs: z.number().optional(),
        })
      )
      .optional(),
  }),
  metadata: z.object({
    auditedAt: z.string(),
    durationMs: z.number().nonnegative(),
    engineVersion: z.string(),
    target: z.string(),
    finalUrl: z.string().optional(),
    redirectCount: z.number().int().nonnegative().optional(),
    redirectChain: z.array(z.string()).optional(),
    httpStatus: z.number().int().optional(),
    htmlBytes: z.number().int().nonnegative(),
    isShopifyDetected: z.boolean(),
    isPasswordProtected: z.boolean().optional(),
    isLikelySpaShell: z.boolean().optional(),
    liquidTemplatesDetected: z.boolean().optional(),
    structuredDataTypes: z.array(z.string()).optional(),
    securityHeaders: z
      .object({
        hsts: z.boolean(),
        referrerPolicy: z.string().optional(),
        xRobotsTag: z.string().optional(),
        contentSecurityPolicy: z.boolean().optional(),
      })
      .optional(),
    robotsTxt: z
      .object({
        status: z.enum([
          'allowed',
          'blocked_adsbot',
          'blocked_facebook',
          'blocked_all',
          'missing',
          'error',
        ]),
        details: z.string().optional(),
      })
      .optional(),
    sitemapDetected: z.boolean().optional(),
    seoPreview: z
      .object({
        title: z.string(),
        description: z.string(),
        url: z.string(),
        ogTitle: z.string().optional(),
        ogDescription: z.string().optional(),
        ogImage: z.string().optional(),
        siteName: z.string().optional(),
      })
      .optional(),
    presetId: z.string().optional(),
  }),
});

export const AuditHistoryArraySchema = z.array(AuditResultSchema);

export function formatZodFieldErrors(
  error: z.ZodError
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : 'root';
    const existing = fieldErrors[key] ?? [];
    existing.push(issue.message);
    fieldErrors[key] = existing;
  }
  return fieldErrors;
}
