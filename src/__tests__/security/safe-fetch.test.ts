// @vitest-environment node
import { EventEmitter } from 'node:events';
import type http from 'node:http';
import { PassThrough } from 'node:stream';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';

import {
  SafeFetchError,
  safeFetchHtml,
  type SafeFetchDeps,
} from '@/lib/security/safe-fetch';

interface MockResponseSpec {
  statusCode: number;
  headers: Record<string, string>;
  body?: Buffer | string;
  chunkSize?: number;
  delayMs?: number;
}

type CapturedLookupEntry = {
  address: string | Array<{ address: string; family: number }>;
  family?: number;
};

function createMockHttpRequest(
  responses: MockResponseSpec[],
  capturedLookups: CapturedLookupEntry[]
) {
  let callIndex = 0;

  return (
    _url: URL,
    options: http.RequestOptions,
    callback: (res: http.IncomingMessage) => void
  ): http.ClientRequest => {
    const spec = responses[callIndex] ?? responses[responses.length - 1]!;
    callIndex += 1;

    const reqEmitter = new EventEmitter();
    const mockReq = reqEmitter as unknown as http.ClientRequest;

    mockReq.destroy = (() => mockReq) as http.ClientRequest['destroy'];

    mockReq.end = (() => {
      if (typeof options.lookup === 'function') {
        options.lookup('example.com', { all: true }, (_err, addresses, family) => {
          capturedLookups.push({ address: addresses, family });
        });
      }

      const timer = setTimeout(() => {
        if (options.signal?.aborted) {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reqEmitter.emit('error', abortErr);
          return;
        }

        const passThrough = new PassThrough();
        const incoming = passThrough as unknown as http.IncomingMessage;
        incoming.statusCode = spec.statusCode;
        incoming.headers = spec.headers;
        callback(incoming);

        const buf = Buffer.isBuffer(spec.body)
          ? spec.body
          : Buffer.from(spec.body ?? '', 'utf8');

        if (spec.chunkSize && spec.chunkSize > 0) {
          for (let offset = 0; offset < buf.length; offset += spec.chunkSize) {
            passThrough.push(buf.subarray(offset, offset + spec.chunkSize));
          }
          passThrough.push(null);
        } else {
          passThrough.end(buf);
        }
      }, spec.delayMs ?? 0);

      options.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reqEmitter.emit('error', abortErr);
        },
        { once: true }
      );

      return mockReq;
    }) as http.ClientRequest['end'];

    return mockReq;
  };
}

async function expectSafeFetchCode(
  fn: () => Promise<unknown>,
  expectedCode: string,
  expectedStatus: number
) {
  try {
    await fn();
    expect.unreachable(`Expected SafeFetchError(${expectedCode})`);
  } catch (err) {
    expect(err).toBeInstanceOf(SafeFetchError);
    const safeErr = err as SafeFetchError;
    expect(safeErr.auditError.code).toBe(expectedCode);
    expect(safeErr.auditError.httpStatus).toBe(expectedStatus);
  }
}

describe('safeFetchHtml', () => {
  it('blocks non-http protocols, embedded credentials, non-standard ports, and localhost', async () => {
    await expectSafeFetchCode(
      () => safeFetchHtml('not-a-url'),
      'INVALID_URL',
      400
    );
    await expectSafeFetchCode(
      () => safeFetchHtml('file:///etc/passwd'),
      'SSRF_BLOCKED',
      403
    );
    await expectSafeFetchCode(
      () => safeFetchHtml('https://user:pass@example.com'),
      'SSRF_BLOCKED',
      403
    );
    await expectSafeFetchCode(
      () => safeFetchHtml('http://example.com:6379/'),
      'SSRF_BLOCKED',
      403
    );
    await expectSafeFetchCode(
      () => safeFetchHtml('http://localhost/admin'),
      'SSRF_BLOCKED',
      403
    );
  });

  it('fails closed when DNS returns any restricted IP (mixed public + private)', async () => {
    const deps: SafeFetchDeps = {
      lookupAll: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ],
    };

    await expectSafeFetchCode(
      () => safeFetchHtml('https://rebind.example.com', deps),
      'SSRF_BLOCKED',
      403
    );
  });

  it('pins the validated IP onto the socket lookup and returns valid HTML', async () => {
    const capturedLookups: CapturedLookupEntry[] = [];
    const mockReq = createMockHttpRequest(
      [
        {
          statusCode: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
          body: '<html><head><title>Store</title></head><body><h1>Ok</h1></body></html>',
        },
      ],
      capturedLookups
    );

    const result = await safeFetchHtml('https://shop.example.com/landing', {
      lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsRequest: mockReq,
    });

    expect(result.finalUrl).toBe('https://shop.example.com/landing');
    expect(result.redirectCount).toBe(0);
    expect(result.html).toContain('<h1>Ok</h1>');
    expect(capturedLookups[0]?.address).toEqual([
      { address: '93.184.216.34', family: 4 },
    ]);
  });

  it('blocks redirect chains that pivot to loopback or metadata IPs', async () => {
    const capturedLookups: CapturedLookupEntry[] = [];
    const mockReq = createMockHttpRequest(
      [
        {
          statusCode: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        },
      ],
      capturedLookups
    );

    await expectSafeFetchCode(
      () =>
        safeFetchHtml('https://shop.example.com/out', {
          lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
          httpsRequest: mockReq,
          httpRequest: mockReq,
        }),
      'SSRF_BLOCKED',
      403
    );
  });

  it('enforces max redirect hops and rejects non-HTML content types', async () => {
    const capturedLookups: CapturedLookupEntry[] = [];
    const redirectLoopReq = createMockHttpRequest(
      [
        { statusCode: 301, headers: { location: 'https://shop.example.com/1' } },
        { statusCode: 302, headers: { location: 'https://shop.example.com/2' } },
        { statusCode: 302, headers: { location: 'https://shop.example.com/3' } },
      ],
      capturedLookups
    );

    await expectSafeFetchCode(
      () =>
        safeFetchHtml('https://shop.example.com/0', {
          lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
          httpsRequest: redirectLoopReq,
          maxRedirects: 2,
        }),
      'TOO_MANY_REDIRECTS',
      422
    );

    const jsonReq = createMockHttpRequest(
      [
        {
          statusCode: 200,
          headers: { 'content-type': 'application/json' },
          body: '{"ok":true}',
        },
      ],
      capturedLookups
    );

    await expectSafeFetchCode(
      () =>
        safeFetchHtml('https://api.example.com/data', {
          lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
          httpsRequest: jsonReq,
        }),
      'UNSUPPORTED_CONTENT_TYPE',
      422
    );
  });

  it('rejects oversized responses and gzip zip bombs exceeding maxBodyBytes', async () => {
    const capturedLookups: CapturedLookupEntry[] = [];
    const hugePlain = 'A'.repeat(2048);
    const gzipBomb = zlib.gzipSync(Buffer.from('X'.repeat(4096), 'utf8'));

    const plainReq = createMockHttpRequest(
      [
        {
          statusCode: 200,
          headers: { 'content-type': 'text/html' },
          body: hugePlain,
          chunkSize: 512,
        },
      ],
      capturedLookups
    );

    await expectSafeFetchCode(
      () =>
        safeFetchHtml('https://shop.example.com/large', {
          lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
          httpsRequest: plainReq,
          maxBodyBytes: 1024,
        }),
      'PAYLOAD_TOO_LARGE',
      413
    );

    const zipReq = createMockHttpRequest(
      [
        {
          statusCode: 200,
          headers: {
            'content-type': 'text/html',
            'content-encoding': 'gzip',
          },
          body: gzipBomb,
        },
      ],
      capturedLookups
    );

    await expectSafeFetchCode(
      () =>
        safeFetchHtml('https://shop.example.com/bomb', {
          lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
          httpsRequest: zipReq,
          maxBodyBytes: 1024,
        }),
      'PAYLOAD_TOO_LARGE',
      413
    );
  });

  it('aborts slow upstream requests with FETCH_TIMEOUT', async () => {
    const capturedLookups: CapturedLookupEntry[] = [];
    const slowReq = createMockHttpRequest(
      [
        {
          statusCode: 200,
          headers: { 'content-type': 'text/html' },
          body: '<html></html>',
          delayMs: 250,
        },
      ],
      capturedLookups
    );

    await expectSafeFetchCode(
      () =>
        safeFetchHtml('https://slow.example.com/', {
          lookupAll: async () => [{ address: '93.184.216.34', family: 4 }],
          httpsRequest: slowReq,
          timeoutMs: 30,
        }),
      'FETCH_TIMEOUT',
      504
    );
  });
});
