import dns from 'node:dns';
import type { LookupAddress, LookupOptions } from 'node:dns';
import http from 'node:http';
import type { IncomingMessage, RequestOptions } from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { Transform } from 'node:stream';
import zlib from 'node:zlib';

import { isBlockedHostname, isBlockedIp } from '@/lib/security/ip-validator';
import type { AuditError } from '@/lib/types/audit';
import { MAX_HTML_BYTES } from '@/lib/validation/audit-request';

export const MAX_REDIRECT_HOPS = 5;
export const DEFAULT_FETCH_TIMEOUT_MS = 8_000;

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const ALLOWED_MIME_TYPES = new Set(['text/html', 'application/xhtml+xml']);
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

export class SafeFetchError extends Error {
  readonly auditError: AuditError;

  constructor(auditError: AuditError) {
    super(auditError.message);
    this.name = 'SafeFetchError';
    this.auditError = auditError;
  }
}

export interface SafeFetchResult {
  html: string;
  finalUrl: string;
  redirectCount: number;
  htmlBytes: number;
  contentType: string;
  fetchDurationMs: number;
}

export interface SafeFetchDeps {
  lookupAll?: (hostname: string) => Promise<LookupAddress[]>;
  httpRequest?: (
    url: URL,
    options: RequestOptions,
    callback: (res: IncomingMessage) => void
  ) => http.ClientRequest;
  httpsRequest?: (
    url: URL,
    options: RequestOptions,
    callback: (res: IncomingMessage) => void
  ) => http.ClientRequest;
  timeoutMs?: number;
  maxBodyBytes?: number;
  maxRedirects?: number;
}

interface ResolvedTarget {
  url: URL;
  records: LookupAddress[];
  hostnameIsIpLiteral: boolean;
}

function defaultLookupAll(hostname: string): Promise<LookupAddress[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

function makePinnedLookup(
  records: LookupAddress[]
): NonNullable<RequestOptions['lookup']> {
  const primary = records[0]!;
  return (
    _hostname: string,
    options: LookupOptions,
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number
    ) => void
  ) => {
    if (options.all) {
      callback(null, records);
      return;
    }
    callback(null, primary.address, primary.family);
  };
}

function isAllowedPortForProtocol(protocol: string, port: string): boolean {
  if (port === '') return true;
  if (protocol === 'http:') return port === '80';
  if (protocol === 'https:') return port === '443';
  return false;
}

function parseAndValidateUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SafeFetchError({
      code: 'INVALID_URL',
      message: 'Please provide a valid http:// or https:// URL.',
      httpStatus: 400,
    });
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new SafeFetchError({
      code: 'SSRF_BLOCKED',
      message: `Protocol "${parsed.protocol}" is not permitted. Only HTTP and HTTPS are allowed.`,
      httpStatus: 403,
    });
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new SafeFetchError({
      code: 'SSRF_BLOCKED',
      message: 'URLs containing embedded credentials are not permitted.',
      httpStatus: 403,
    });
  }

  if (!isAllowedPortForProtocol(parsed.protocol, parsed.port)) {
    throw new SafeFetchError({
      code: 'SSRF_BLOCKED',
      message: 'Non-standard ports are blocked. Only default HTTP (80) and HTTPS (443) ports are allowed.',
      httpStatus: 403,
    });
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new SafeFetchError({
      code: 'SSRF_BLOCKED',
      message: 'Target host is restricted and cannot be audited.',
      httpStatus: 403,
    });
  }

  return parsed;
}

async function resolveAndValidateTarget(
  url: URL,
  lookupAll: (hostname: string) => Promise<LookupAddress[]>
): Promise<ResolvedTarget> {
  const unbracketed = url.hostname.replace(/^\[(.*)\]$/, '$1');
  const ipVersion = isIP(unbracketed);

  if (ipVersion === 4 || ipVersion === 6) {
    if (isBlockedIp(unbracketed)) {
      throw new SafeFetchError({
        code: 'SSRF_BLOCKED',
        message: 'Target IP address is restricted and cannot be audited.',
        httpStatus: 403,
      });
    }
    return {
      url,
      records: [{ address: unbracketed, family: ipVersion }],
      hostnameIsIpLiteral: true,
    };
  }

  let records: LookupAddress[];
  try {
    records = await lookupAll(url.hostname);
  } catch {
    throw new SafeFetchError({
      code: 'NETWORK_ERROR',
      message: `Could not resolve hostname "${url.hostname}".`,
      httpStatus: 502,
      details: { url: url.toString() },
    });
  }

  if (records.length === 0) {
    throw new SafeFetchError({
      code: 'NETWORK_ERROR',
      message: `No DNS records found for "${url.hostname}".`,
      httpStatus: 502,
      details: { url: url.toString() },
    });
  }

  // Fail closed if ANY DNS answer resolves to a private or restricted IP
  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new SafeFetchError({
        code: 'SSRF_BLOCKED',
        message: 'Target host resolves to a restricted network address.',
        httpStatus: 403,
      });
    }
  }

  const validRecords = records.filter(
    (record) => record.family === 4 || record.family === 6
  );
  if (validRecords.length === 0) {
    throw new SafeFetchError({
      code: 'NETWORK_ERROR',
      message: `Unable to determine valid IP family for "${url.hostname}".`,
      httpStatus: 502,
    });
  }

  return {
    url,
    records: validRecords,
    hostnameIsIpLiteral: false,
  };
}

function extractMimeType(rawContentType: string | string[] | undefined): string {
  const headerValue = Array.isArray(rawContentType)
    ? rawContentType[0]
    : rawContentType;
  if (!headerValue) {
    return '';
  }
  return headerValue.split(';')[0]?.trim().toLowerCase() ?? '';
}

function createDecompressStream(
  contentEncoding: string | string[] | undefined
): { stream: Transform | null; unsupported: boolean } {
  const raw = Array.isArray(contentEncoding)
    ? contentEncoding[0]
    : contentEncoding;
  const encoding = raw?.trim().toLowerCase() ?? '';

  if (encoding === '' || encoding === 'identity') {
    return { stream: null, unsupported: false };
  }
  if (encoding === 'gzip' || encoding === 'x-gzip') {
    return { stream: zlib.createGunzip(), unsupported: false };
  }
  if (encoding === 'deflate') {
    return { stream: zlib.createInflate(), unsupported: false };
  }
  if (encoding === 'br') {
    return { stream: zlib.createBrotliDecompress(), unsupported: false };
  }
  return { stream: null, unsupported: true };
}

function readBoundedHtmlStream(
  res: IncomingMessage,
  maxBodyBytes: number,
  signal: AbortSignal
): Promise<{ html: string; htmlBytes: number }> {
  return new Promise((resolve, reject) => {
    const encoding = createDecompressStream(res.headers['content-encoding']);
    if (encoding.unsupported) {
      res.destroy();
      reject(
        new SafeFetchError({
          code: 'UNSUPPORTED_CONTENT_TYPE',
          message: 'Unsupported Content-Encoding returned by target server.',
          httpStatus: 422,
        })
      );
      return;
    }

    let settled = false;
    let resEnded = false;
    let wireBytes = 0;
    let decodedBytes = 0;
    const chunks: Buffer[] = [];
    const decompressor = encoding.stream;

    const fail = (err: SafeFetchError) => {
      if (settled) return;
      settled = true;
      res.destroy();
      decompressor?.destroy();
      reject(err);
    };

    const onAbort = () => {
      fail(
        new SafeFetchError({
          code: 'FETCH_TIMEOUT',
          message: 'Target page took too long to respond.',
          httpStatus: 504,
        })
      );
    };

    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });

    const cleanup = () => {
      signal.removeEventListener('abort', onAbort);
    };

    const pushDecodedChunk = (chunk: Buffer) => {
      if (settled) return;
      decodedBytes += chunk.byteLength;
      if (decodedBytes > maxBodyBytes) {
        cleanup();
        fail(
          new SafeFetchError({
            code: 'PAYLOAD_TOO_LARGE',
            message: `Page HTML exceeds the ${maxBodyBytes} byte size limit.`,
            httpStatus: 413,
            details: { maxBytes: maxBodyBytes, actualBytes: decodedBytes },
          })
        );
        return;
      }
      chunks.push(chunk);
    };

    res.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      wireBytes += buf.byteLength;
      if (wireBytes > maxBodyBytes) {
        cleanup();
        fail(
          new SafeFetchError({
            code: 'PAYLOAD_TOO_LARGE',
            message: `Response payload exceeds the ${maxBodyBytes} byte size limit.`,
            httpStatus: 413,
            details: { maxBytes: maxBodyBytes, actualBytes: wireBytes },
          })
        );
        return;
      }
      if (decompressor) {
        decompressor.write(buf);
      } else {
        pushDecodedChunk(buf);
      }
    });

    if (decompressor) {
      decompressor.on('data', (chunk: Buffer | string) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        pushDecodedChunk(buf);
      });

      decompressor.on('end', () => {
        if (settled) return;
        settled = true;
        cleanup();
        const combined = Buffer.concat(chunks);
        resolve({
          html: combined.toString('utf8'),
          htmlBytes: combined.byteLength,
        });
      });

      decompressor.on('error', () => {
        cleanup();
        fail(
          new SafeFetchError({
            code: 'NETWORK_ERROR',
            message: 'Failed to decompress target HTML response.',
            httpStatus: 502,
          })
        );
      });
    }

    res.on('end', () => {
      resEnded = true;
      if (decompressor) {
        decompressor.end();
        return;
      }
      if (settled) return;
      settled = true;
      cleanup();
      const combined = Buffer.concat(chunks);
      resolve({
        html: combined.toString('utf8'),
        htmlBytes: combined.byteLength,
      });
    });

    res.on('error', () => {
      cleanup();
      fail(
        new SafeFetchError({
          code: 'NETWORK_ERROR',
          message: 'Connection interrupted while reading target page.',
          httpStatus: 502,
        })
      );
    });

    res.on('close', () => {
      if (!settled && !resEnded && !res.complete) {
        cleanup();
        fail(
          new SafeFetchError({
            code: 'NETWORK_ERROR',
            message: 'Target server closed the connection before completing response.',
            httpStatus: 502,
          })
        );
      }
    });
  });
}

function executeSingleRequest(
  target: ResolvedTarget,
  deps: Required<
    Pick<SafeFetchDeps, 'httpRequest' | 'httpsRequest' | 'maxBodyBytes'>
  >,
  signal: AbortSignal
): Promise<
  | { kind: 'redirect'; location: string }
  | { kind: 'html'; html: string; htmlBytes: number; contentType: string }
> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(
        new SafeFetchError({
          code: 'FETCH_TIMEOUT',
          message: 'Target page request timed out.',
          httpStatus: 504,
        })
      );
      return;
    }

    const isHttps = target.url.protocol === 'https:';
    const requestFn = isHttps ? deps.httpsRequest : deps.httpRequest;

    const options: RequestOptions & { servername?: string } = {
      method: 'GET',
      lookup: makePinnedLookup(target.records),
      headers: {
        Host: target.url.host,
        'User-Agent':
          'AdGuardAuditor/1.0 (+https://github.com/Jeel15patel/adguard-auditor)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'Accept-Encoding': 'gzip, deflate, br',
      },
      signal,
    };

    if (isHttps && !target.hostnameIsIpLiteral) {
      options.servername = target.url.hostname;
    }

    const req = requestFn(target.url, options, (res) => {
      const status = res.statusCode ?? 0;

      if (REDIRECT_STATUS_CODES.has(status)) {
        const locationHeader = res.headers.location;
        const location = Array.isArray(locationHeader)
          ? locationHeader[0]
          : locationHeader;
        res.resume();
        if (!location) {
          reject(
            new SafeFetchError({
              code: 'UPSTREAM_HTTP_ERROR',
              message: `Upstream returned redirect status ${status} without a Location header.`,
              httpStatus: 502,
              details: { upstreamStatus: status },
            })
          );
          return;
        }
        resolve({ kind: 'redirect', location });
        return;
      }

      if (status >= 400 || status === 0) {
        res.resume();
        reject(
          new SafeFetchError({
            code: 'UPSTREAM_HTTP_ERROR',
            message:
              status === 403 || status === 429
                ? `Target page blocked automated fetch (HTTP ${status}). Copy View Source and use HTML Snippet mode instead.`
                : `Target page returned HTTP ${status}.`,
            httpStatus: 502,
            details: { upstreamStatus: status, url: target.url.toString() },
          })
        );
        return;
      }

      const contentType = extractMimeType(res.headers['content-type']);
      if (!ALLOWED_MIME_TYPES.has(contentType)) {
        res.destroy();
        reject(
          new SafeFetchError({
            code: 'UNSUPPORTED_CONTENT_TYPE',
            message: `Unsupported Content-Type "${contentType || 'unknown'}". Expected text/html or application/xhtml+xml.`,
            httpStatus: 422,
            details: { contentType: contentType || 'unknown' },
          })
        );
        return;
      }

      const contentLengthRaw = res.headers['content-length'];
      const contentLength = Number(
        Array.isArray(contentLengthRaw) ? contentLengthRaw[0] : contentLengthRaw
      );
      if (Number.isFinite(contentLength) && contentLength > deps.maxBodyBytes) {
        res.destroy();
        reject(
          new SafeFetchError({
            code: 'PAYLOAD_TOO_LARGE',
            message: `Page HTML exceeds the ${deps.maxBodyBytes} byte limit.`,
            httpStatus: 413,
            details: {
              maxBytes: deps.maxBodyBytes,
              actualBytes: contentLength,
            },
          })
        );
        return;
      }

      readBoundedHtmlStream(res, deps.maxBodyBytes, signal)
        .then(({ html, htmlBytes }) =>
          resolve({ kind: 'html', html, htmlBytes, contentType })
        )
        .catch(reject);
    });

    req.on('error', (err) => {
      if (signal.aborted || err.name === 'AbortError') {
        reject(
          new SafeFetchError({
            code: 'FETCH_TIMEOUT',
            message: 'Target page request timed out.',
            httpStatus: 504,
          })
        );
        return;
      }
      reject(
        new SafeFetchError({
          code: 'NETWORK_ERROR',
          message: 'Unable to connect to the target URL.',
          httpStatus: 502,
          details: { url: target.url.toString() },
        })
      );
    });

    req.end();
  });
}

/**
 * Fetches an external HTML page with strict SSRF defenses, DNS pinning,
 * validated manual redirects, content-type enforcement, and zip-bomb caps.
 */
export async function safeFetchHtml(
  rawUrl: string,
  deps: SafeFetchDeps = {}
): Promise<SafeFetchResult> {
  const startedAt = Date.now();
  const timeoutMs = deps.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxBodyBytes = deps.maxBodyBytes ?? MAX_HTML_BYTES;
  const maxRedirects = deps.maxRedirects ?? MAX_REDIRECT_HOPS;
  const lookupAll = deps.lookupAll ?? defaultLookupAll;
  const httpRequest =
    deps.httpRequest ??
    ((url, options, cb) => http.request(url, options, cb));
  const httpsRequest =
    deps.httpsRequest ??
    ((url, options, cb) => https.request(url, options, cb));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = parseAndValidateUrl(rawUrl);

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const target = await resolveAndValidateTarget(currentUrl, lookupAll);
      const outcome = await executeSingleRequest(
        target,
        { httpRequest, httpsRequest, maxBodyBytes },
        controller.signal
      );

      if (outcome.kind === 'html') {
        return {
          html: outcome.html,
          finalUrl: currentUrl.toString(),
          redirectCount: hop,
          htmlBytes: outcome.htmlBytes,
          contentType: outcome.contentType,
          fetchDurationMs: Date.now() - startedAt,
        };
      }

      if (hop >= maxRedirects) {
        throw new SafeFetchError({
          code: 'TOO_MANY_REDIRECTS',
          message: `Exceeded maximum redirect limit (${maxRedirects}).`,
          httpStatus: 422,
          details: { hopCount: hop + 1 },
        });
      }

      let nextUrlStr: string;
      try {
        nextUrlStr = new URL(outcome.location, currentUrl).toString();
      } catch {
        throw new SafeFetchError({
          code: 'INVALID_URL',
          message: 'Upstream returned a malformed redirect Location URL.',
          httpStatus: 502,
        });
      }
      currentUrl = parseAndValidateUrl(nextUrlStr);
    }

    throw new SafeFetchError({
      code: 'TOO_MANY_REDIRECTS',
      message: `Exceeded maximum redirect limit (${maxRedirects}).`,
      httpStatus: 422,
    });
  } finally {
    clearTimeout(timer);
  }
}
