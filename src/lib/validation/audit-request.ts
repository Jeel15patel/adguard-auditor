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

const DetectedPixelSchema = z.object({
  vendor: z.enum([
    'shopify',
    'ga4',
    'ua',
    'gtm',
    'meta',
    'google_ads',
    'tiktok',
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
    lcpMs: z.number().optional(),
    cls: z.number().optional(),
    inpMs: z.number().optional(),
    fcpMs: z.number().optional(),
  }),
  metadata: z.object({
    auditedAt: z.string(),
    durationMs: z.number().nonnegative(),
    engineVersion: z.string(),
    target: z.string(),
    finalUrl: z.string().optional(),
    redirectCount: z.number().int().nonnegative().optional(),
    htmlBytes: z.number().int().nonnegative(),
    isShopifyDetected: z.boolean(),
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
