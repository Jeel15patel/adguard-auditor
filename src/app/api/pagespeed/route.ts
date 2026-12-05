import { connection, NextResponse } from 'next/server';

import {
  fetchPageSpeedInsights,
  isPageSpeedConfigured,
} from '@/lib/integrations/pagespeed';
import {
  parseAndValidatePublicUrl,
  SafeFetchError,
} from '@/lib/security/safe-fetch';
import type { AuditError, PageSpeedApiResponse } from '@/lib/types/audit';
import {
  formatZodFieldErrors,
  PageSpeedRequestSchema,
} from '@/lib/validation/audit-request';

export interface PageSpeedStatusDeps {
  hasKey?: () => boolean;
  waitForRequest?: () => Promise<void>;
}

export interface PageSpeedRouteDeps {
  fetchPageSpeed?: typeof fetchPageSpeedInsights;
}

export function createPageSpeedStatusHandler(deps: PageSpeedStatusDeps = {}) {
  const hasKeyFn = deps.hasKey ?? isPageSpeedConfigured;
  const waitForRequestFn = deps.waitForRequest ?? connection;

  return async function GET(): Promise<NextResponse<{ configured: boolean }>> {
    await waitForRequestFn();
    return NextResponse.json(
      { configured: hasKeyFn() },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  };
}

function jsonError(error: AuditError): NextResponse<PageSpeedApiResponse> {
  return NextResponse.json(
    { ok: false, error },
    { status: error.httpStatus }
  );
}

export function createPageSpeedPostHandler(deps: PageSpeedRouteDeps = {}) {
  const fetchPageSpeedFn = deps.fetchPageSpeed ?? fetchPageSpeedInsights;

  return async function POST(
    request: Request
  ): Promise<NextResponse<PageSpeedApiResponse>> {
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

    const parsed = PageSpeedRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonError({
        code: 'VALIDATION_ERROR',
        message: 'Invalid PageSpeed request payload.',
        httpStatus: 400,
        details: {
          fieldErrors: formatZodFieldErrors(parsed.error),
        },
      });
    }

    try {
      const validatedUrl = parseAndValidatePublicUrl(parsed.data.url);
      const data = await fetchPageSpeedFn(validatedUrl.toString());
      return NextResponse.json({ ok: true, data }, { status: 200 });
    } catch (error) {
      if (error instanceof SafeFetchError) {
        return jsonError(error.auditError);
      }
      return jsonError({
        code: 'INTERNAL_ERROR',
        message: 'Unable to fetch PageSpeed Insights metrics.',
        httpStatus: 500,
      });
    }
  };
}

export const GET = createPageSpeedStatusHandler();
export const POST = createPageSpeedPostHandler();
