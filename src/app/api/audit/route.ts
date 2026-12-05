import { NextResponse } from 'next/server';

import { runAudit } from '@/lib/auditor';
import { analyzeRobotsTxt } from '@/lib/auditor/extractors/assets';
import { fetchPageSpeedInsights } from '@/lib/integrations/pagespeed';
import {
  SafeFetchError,
  safeFetchHtml,
  safeFetchText,
} from '@/lib/security/safe-fetch';
import type {
  AuditApiResponse,
  AuditError,
  RobotsTxtSummary,
} from '@/lib/types/audit';
import {
  AuditRequestSchema,
  formatZodFieldErrors,
  MAX_HTML_BYTES,
} from '@/lib/validation/audit-request';

// Allow 2 MiB HTML payload + JSON wrapper/sourceLabel overhead
const MAX_REQUEST_BODY_BYTES = MAX_HTML_BYTES + 256 * 1024;

export interface AuditRouteDeps {
  fetchHtml?: typeof safeFetchHtml;
  fetchText?: typeof safeFetchText;
  fetchPageSpeed?: typeof fetchPageSpeedInsights;
}

function jsonError(error: AuditError): NextResponse<AuditApiResponse> {
  return NextResponse.json(
    { ok: false, error },
    { status: error.httpStatus }
  );
}

async function readBoundedJsonBody(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false; error: AuditError }> {
  const contentLengthRaw = request.headers.get('content-length');
  if (contentLengthRaw !== null) {
    const contentLength = Number(contentLengthRaw);
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_REQUEST_BODY_BYTES
    ) {
      return {
        ok: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: `Request body exceeds maximum allowed size of ${MAX_REQUEST_BODY_BYTES} bytes.`,
          httpStatus: 413,
          details: {
            maxBytes: MAX_REQUEST_BODY_BYTES,
            actualBytes: contentLength,
          },
        },
      };
    }
  }

  let rawText = '';
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_REQUEST_BODY_BYTES) {
          await reader.cancel();
          return {
            ok: false,
            error: {
              code: 'PAYLOAD_TOO_LARGE',
              message: `Request body exceeds maximum allowed size of ${MAX_REQUEST_BODY_BYTES} bytes.`,
              httpStatus: 413,
              details: {
                maxBytes: MAX_REQUEST_BODY_BYTES,
                actualBytes: totalBytes,
              },
            },
          };
        }
        rawText += decoder.decode(value, { stream: true });
      }
    }
    rawText += decoder.decode();
  } else {
    rawText = await request.text();
    const actualBytes = Buffer.byteLength(rawText, 'utf8');
    if (actualBytes > MAX_REQUEST_BODY_BYTES) {
      return {
        ok: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: `Request body exceeds maximum allowed size of ${MAX_REQUEST_BODY_BYTES} bytes.`,
          httpStatus: 413,
          details: { maxBytes: MAX_REQUEST_BODY_BYTES, actualBytes },
        },
      };
    }
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request body must be valid JSON.',
        httpStatus: 400,
      },
    };
  }
}

export function createAuditPostHandler(deps: AuditRouteDeps = {}) {
  const fetchHtmlFn = deps.fetchHtml ?? safeFetchHtml;
  const fetchTextFn = deps.fetchText ?? safeFetchText;
  const fetchPageSpeedFn = deps.fetchPageSpeed ?? fetchPageSpeedInsights;

  return async function POST(
    request: Request
  ): Promise<NextResponse<AuditApiResponse>> {
    const bodyResult = await readBoundedJsonBody(request);
    if (!bodyResult.ok) {
      return jsonError(bodyResult.error);
    }

    const parsed = AuditRequestSchema.safeParse(bodyResult.data);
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

      let robotsTxt: RobotsTxtSummary | undefined;
      let sitemapDetected = false;
      try {
        const robotsUrl = new URL('/robots.txt', fetched.finalUrl).toString();
        const robotsRes = await fetchTextFn(robotsUrl);
        const analyzed = analyzeRobotsTxt(robotsRes.statusCode, robotsRes.text);
        robotsTxt = analyzed.summary;
        sitemapDetected = analyzed.sitemapDetected;
      } catch {
        robotsTxt = {
          status: 'error',
          details: 'robots.txt could not be fetched.',
        };
      }

      const shouldFetchPsi = input.options?.includePageSpeed !== false;
      const pageSpeed = shouldFetchPsi
        ? await fetchPageSpeedFn(fetched.finalUrl)
        : {
            status: 'skipped' as const,
            reason: 'PageSpeed Insights deferred to asynchronous fetch.',
          };

      const result = runAudit({
        mode: 'url',
        html: fetched.html,
        target: input.url,
        finalUrl: fetched.finalUrl,
        httpStatus: fetched.statusCode,
        redirectCount: fetched.redirectCount,
        redirectChain: fetched.redirectChain,
        headers: fetched.headers,
        robotsTxt,
        sitemapDetected,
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
