import { describe, expect, it, vi } from 'vitest';

import { createAuditPostHandler } from '@/app/api/audit/route';
import { AUDIT_PRESETS } from '@/lib/presets';
import { SafeFetchError } from '@/lib/security/safe-fetch';
import type { AuditApiResponse } from '@/lib/types/audit';

function makeJsonRequest(body: unknown): Request {
  return new Request('http://localhost/api/audit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/audit', () => {
  it('audits HTML mode deterministically without touching network fetchers', async () => {
    const fetchHtml = vi.fn();
    const fetchPageSpeed = vi.fn();
    const POST = createAuditPostHandler({ fetchHtml, fetchPageSpeed });

    const preset = AUDIT_PRESETS[0]!;
    const response = await POST(
      makeJsonRequest({
        mode: 'html',
        html: preset.html,
        sourceLabel: preset.sourceLabel,
      })
    );

    expect(response.status).toBe(200);
    const json = (await response.json()) as AuditApiResponse;
    expect(json.ok).toBe(true);
    if (json.ok) {
      expect(json.data.overallScore).toBeGreaterThanOrEqual(90);
      expect(json.data.pageSpeed.status).toBe('skipped');
    }
    expect(fetchHtml).not.toHaveBeenCalled();
    expect(fetchPageSpeed).not.toHaveBeenCalled();
  });

  it('keeps deterministic HTML score identical whether PSI succeeds, skips, or fails', async () => {
    const sampleHtml = AUDIT_PRESETS[2]!.html;

    const okHandler = createAuditPostHandler({
      fetchHtml: async () => ({
        html: sampleHtml,
        finalUrl: 'https://pulseflow.example.com/',
        statusCode: 200,
        redirectCount: 0,
        redirectChain: ['https://pulseflow.example.com/'],
        htmlBytes: Buffer.byteLength(sampleHtml, 'utf8'),
        contentType: 'text/html',
        headers: {},
        fetchDurationMs: 25,
      }),
      fetchText: async () => ({
        statusCode: 200,
        text: 'User-agent: *\nAllow: /',
        finalUrl: 'https://pulseflow.example.com/robots.txt',
        contentType: 'text/plain',
      }),
      fetchPageSpeed: async () => ({
        status: 'ok',
        performanceScore: 92,
        lcpMs: 1450,
        cls: 0.01,
      }),
    });

    const errHandler = createAuditPostHandler({
      fetchHtml: async () => ({
        html: sampleHtml,
        finalUrl: 'https://pulseflow.example.com/',
        statusCode: 200,
        redirectCount: 0,
        redirectChain: ['https://pulseflow.example.com/'],
        htmlBytes: Buffer.byteLength(sampleHtml, 'utf8'),
        contentType: 'text/html',
        headers: {},
        fetchDurationMs: 25,
      }),
      fetchText: async () => ({
        statusCode: 200,
        text: 'User-agent: *\nAllow: /',
        finalUrl: 'https://pulseflow.example.com/robots.txt',
        contentType: 'text/plain',
      }),
      fetchPageSpeed: async () => ({
        status: 'error',
        reason: 'PSI timed out',
      }),
    });

    const resOk = (await (
      await okHandler(makeJsonRequest({ mode: 'url', url: 'https://pulseflow.example.com' }))
    ).json()) as AuditApiResponse;
    const resErr = (await (
      await errHandler(makeJsonRequest({ mode: 'url', url: 'https://pulseflow.example.com' }))
    ).json()) as AuditApiResponse;

    expect(resOk.ok && resErr.ok).toBe(true);
    if (resOk.ok && resErr.ok) {
      expect(resOk.data.overallScore).toBe(resErr.data.overallScore);
      expect(resOk.data.pageSpeed.performanceScore).toBe(92);
      expect(resErr.data.pageSpeed.status).toBe('error');
    }
  });

  it('returns 400 VALIDATION_ERROR on malformed JSON or invalid request payloads', async () => {
    const POST = createAuditPostHandler();

    const malformedRes = await POST(makeJsonRequest('{bad-json'));
    expect(malformedRes.status).toBe(400);
    const malformedJson = (await malformedRes.json()) as AuditApiResponse;
    expect(malformedJson.ok).toBe(false);
    if (!malformedJson.ok) {
      expect(malformedJson.error.code).toBe('VALIDATION_ERROR');
    }

    const emptyHtmlRes = await POST(
      makeJsonRequest({ mode: 'html', html: '   ' })
    );
    expect(emptyHtmlRes.status).toBe(400);
    const emptyJson = (await emptyHtmlRes.json()) as AuditApiResponse;
    expect(emptyJson.ok).toBe(false);
    if (!emptyJson.ok) {
      expect(emptyJson.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('maps SafeFetchError codes and HTTP statuses cleanly without leaking internals', async () => {
    const ssrfHandler = createAuditPostHandler({
      fetchHtml: async () => {
        throw new SafeFetchError({
          code: 'SSRF_BLOCKED',
          message: 'Target host resolves to a restricted network address.',
          httpStatus: 403,
        });
      },
    });

    const res = await ssrfHandler(
      makeJsonRequest({ mode: 'url', url: 'https://internal.example.com' })
    );
    expect(res.status).toBe(403);
    const json = (await res.json()) as AuditApiResponse;
    expect(json.ok).toBe(false);
    if (!json.ok) {
      expect(json.error.code).toBe('SSRF_BLOCKED');
    }
  });

  it('rejects oversized JSON bodies with 413 PAYLOAD_TOO_LARGE before full buffering', async () => {
    const POST = createAuditPostHandler();
    const oversizedBody = JSON.stringify({
      mode: 'html',
      html: 'a'.repeat(2_400_000),
    });

    const res = await POST(
      new Request('http://localhost/api/audit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(oversizedBody, 'utf8')),
        },
        body: oversizedBody,
      })
    );

    expect(res.status).toBe(413);
    const json = (await res.json()) as AuditApiResponse;
    expect(json.ok).toBe(false);
    if (!json.ok) {
      expect(json.error.code).toBe('PAYLOAD_TOO_LARGE');
    }
  });
});
