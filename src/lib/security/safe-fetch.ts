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
export const MAX_AUX_TEXT_BYTES = 262_144; // 256 KiB for robots.txt / sitemap.xml

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const ALLOWED_HTML_MIME_TYPES = new Set(['text/html', 'application/xhtml+xml']);
const ALLOWED_TEXT_MIME_TYPES = new Set([
  'text/plain',
  'text/xml',
  'application/xml',
  'text/html',
]);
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
  statusCode: number;
  redirectCount: number;
  redirectChain: string[];
  htmlBytes: number;
  contentType: string;
  headers: Record<string, string>;
  fetchDurationMs: number;
}

export interface SafeTextFetchResult {
  statusCode: number;
  text: string;
  finalUrl: string;
  contentType: string;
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

export function parseAndValidatePublicUrl(rawUrl: string): URL {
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
      message:
        'Non-standard ports are blocked. Only default HTTP (80) and HTTPS (443) ports are allowed.',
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

function normalizeHeaders(
  rawHeaders: IncomingMessage['headers']
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    result[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : value;
  }
  return result;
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

function readBoundedStream(
  res: IncomingMessage,
  maxBodyBytes: number,
  signal: AbortSignal
): Promise<{ body: string; bytes: number }> {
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
            message: `Page payload exceeds the ${maxBodyBytes} byte size limit.`,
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
          body: combined.toString('utf8'),
          bytes: combined.byteLength,
        });
      });

      decompressor.on('error', () => {
        cleanup();
        fail(
          new SafeFetchError({
            code: 'NETWORK_ERROR',
            message: 'Failed to decompress target response.',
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
        body: combined.toString('utf8'),
        bytes: combined.byteLength,
      });
    });

    res.on('error', () => {
      cleanup();
      fail(
        new SafeFetchError({
          code: 'NETWORK_ERROR',
          message: 'Connection interrupted while reading target response.',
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

interface SingleRequestPolicy {
  allowedMimeTypes: Set<string>;
  allowErrorStatus: boolean;
  acceptHeader: string;
  maxBodyBytes: number;
}

function executeSingleRequest(
  target: ResolvedTarget,
  deps: Required<Pick<SafeFetchDeps, 'httpRequest' | 'httpsRequest'>>,
  policy: SingleRequestPolicy,
  signal: AbortSignal
): Promise<
  | { kind: 'redirect'; location: string }
  | {
      kind: 'body';
      body: string;
      bytes: number;
      contentType: string;
      statusCode: number;
      headers: Record<string, string>;
    }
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
        Accept: policy.acceptHeader,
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

      if (!policy.allowErrorStatus && (status >= 400 || status === 0)) {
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
      if (
        !(policy.allowErrorStatus && status >= 400) &&
        !policy.allowedMimeTypes.has(contentType)
      ) {
        res.destroy();
        reject(
          new SafeFetchError({
            code: 'UNSUPPORTED_CONTENT_TYPE',
            message: `Unsupported Content-Type "${contentType || 'unknown'}".`,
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
      if (Number.isFinite(contentLength) && contentLength > policy.maxBodyBytes) {
        res.destroy();
        reject(
          new SafeFetchError({
            code: 'PAYLOAD_TOO_LARGE',
            message: `Response exceeds the ${policy.maxBodyBytes} byte limit.`,
            httpStatus: 413,
            details: {
              maxBytes: policy.maxBodyBytes,
              actualBytes: contentLength,
            },
          })
        );
        return;
      }

      const headers = normalizeHeaders(res.headers);
      if (policy.allowErrorStatus && status >= 400) {
        res.resume();
        resolve({
          kind: 'body',
          body: '',
          bytes: 0,
          contentType,
          statusCode: status,
          headers,
        });
        return;
      }

      readBoundedStream(res, policy.maxBodyBytes, signal)
        .then(({ body, bytes }) =>
          resolve({
            kind: 'body',
            body,
            bytes,
            contentType,
            statusCode: status,
            headers,
          })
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

async function runValidatedFetchPipeline(
  rawUrl: string,
  deps: SafeFetchDeps,
  policy: SingleRequestPolicy
): Promise<{
  body: string;
  bytes: number;
  finalUrl: string;
  statusCode: number;
  redirectCount: number;
  redirectChain: string[];
  contentType: string;
  headers: Record<string, string>;
  fetchDurationMs: number;
}> {
  const startedAt = Date.now();
  const timeoutMs = deps.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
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
    let currentUrl = parseAndValidatePublicUrl(rawUrl);
    const redirectChain: string[] = [currentUrl.toString()];

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const target = await resolveAndValidateTarget(currentUrl, lookupAll);
      const outcome = await executeSingleRequest(
        target,
        { httpRequest, httpsRequest },
        policy,
        controller.signal
      );

      if (outcome.kind === 'body') {
        return {
          body: outcome.body,
          bytes: outcome.bytes,
          finalUrl: currentUrl.toString(),
          statusCode: outcome.statusCode,
          redirectCount: hop,
          redirectChain,
          contentType: outcome.contentType,
          headers: outcome.headers,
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
      currentUrl = parseAndValidatePublicUrl(nextUrlStr);
      redirectChain.push(currentUrl.toString());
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

/**
 * Fetches an external HTML page with strict SSRF defenses, DNS pinning,
 * validated manual redirects, content-type enforcement, and zip-bomb caps.
 */
export async function safeFetchHtml(
  rawUrl: string,
  deps: SafeFetchDeps = {}
): Promise<SafeFetchResult> {
  const res = await runValidatedFetchPipeline(rawUrl, deps, {
    allowedMimeTypes: ALLOWED_HTML_MIME_TYPES,
    allowErrorStatus: false,
    acceptHeader: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
    maxBodyBytes: deps.maxBodyBytes ?? MAX_HTML_BYTES,
  });

  return {
    html: res.body,
    finalUrl: res.finalUrl,
    statusCode: res.statusCode,
    redirectCount: res.redirectCount,
    redirectChain: res.redirectChain,
    htmlBytes: res.bytes,
    contentType: res.contentType,
    headers: res.headers,
    fetchDurationMs: res.fetchDurationMs,
  };
}

/**
 * Fetches auxiliary site resources such as /robots.txt or /sitemap.xml
 * through the exact same SSRF-hardened DNS-pinning pipeline.
 */
export async function safeFetchText(
  rawUrl: string,
  deps: SafeFetchDeps = {}
): Promise<SafeTextFetchResult> {
  const res = await runValidatedFetchPipeline(
    rawUrl,
    { timeoutMs: 3_000, ...deps },
    {
      allowedMimeTypes: ALLOWED_TEXT_MIME_TYPES,
      allowErrorStatus: true,
      acceptHeader: 'text/plain,application/xml,text/xml;q=0.9,*/*;q=0.1',
      maxBodyBytes: deps.maxBodyBytes ?? MAX_AUX_TEXT_BYTES,
    }
  );

  return {
    statusCode: res.statusCode,
    text: res.body,
    finalUrl: res.finalUrl,
    contentType: res.contentType,
  };
}
