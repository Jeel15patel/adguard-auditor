import { NextResponse } from 'next/server';

import { runAudit } from '@/lib/auditor';
import { fetchPageSpeedInsights } from '@/lib/integrations/pagespeed';
import { SafeFetchError, safeFetchHtml } from '@/lib/security/safe-fetch';
import type { AuditApiResponse, AuditError } from '@/lib/types/audit';
import {
  AuditRequestSchema,
  formatZodFieldErrors,
} from '@/lib/validation/audit-request';

export interface AuditRouteDeps {
  fetchHtml?: typeof safeFetchHtml;
  fetchPageSpeed?: typeof fetchPageSpeedInsights;
}

function jsonError(error: AuditError): NextResponse<AuditApiResponse> {
  return NextResponse.json(
    { ok: false, error },
    { status: error.httpStatus }
  );
}

export function createAuditPostHandler(deps: AuditRouteDeps = {}) {
  const fetchHtmlFn = deps.fetchHtml ?? safeFetchHtml;
  const fetchPageSpeedFn = deps.fetchPageSpeed ?? fetchPageSpeedInsights;

  return async function POST(
    request: Request
  ): Promise<NextResponse<AuditApiResponse>> {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return jsonError({
        code: 'VALIDATION_ERROR',
        message: 'Request body must be valid JSON.',
        httpStatus: 400,
      });
    }

    const parsed = AuditRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonError({
        code: 'VALIDATION_ERROR',
        message: 'Invalid audit request payload.',
        httpStatus: 400,
        details: {
          fieldErrors: formatZodFieldErrors(parsed.error),
        },
      });
    }

    const input = parsed.data;

    if (input.mode === 'html') {
      const result = runAudit({
        mode: 'html',
        html: input.html,
        target: input.sourceLabel ?? 'HTML Snippet',
        presetId: input.options?.presetId,
      });
      return NextResponse.json({ ok: true, data: result }, { status: 200 });
    }

    try {
      const fetched = await fetchHtmlFn(input.url);
      const shouldFetchPsi = input.options?.includePageSpeed !== false;
      const pageSpeed = shouldFetchPsi
        ? await fetchPageSpeedFn(fetched.finalUrl)
        : {
            status: 'skipped' as const,
            reason: 'PageSpeed Insights disabled in request options.',
          };

      const result = runAudit({
        mode: 'url',
        html: fetched.html,
        target: input.url,
        finalUrl: fetched.finalUrl,
        redirectCount: fetched.redirectCount,
        htmlBytes: fetched.htmlBytes,
        pageSpeed,
        presetId: input.options?.presetId,
      });

      return NextResponse.json({ ok: true, data: result }, { status: 200 });
    } catch (error) {
      if (error instanceof SafeFetchError) {
        return jsonError(error.auditError);
      }

      return jsonError({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred while auditing the target URL.',
        httpStatus: 500,
      });
    }
  };
}

export const POST = createAuditPostHandler();
