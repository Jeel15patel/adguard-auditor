import { isIP } from 'node:net';

interface CidrRange {
  base: bigint;
  mask: bigint;
}

const IPV4_MAX_BITS = 32n;
const IPV6_MAX_BITS = 128n;
const IPV4_ALL_ONES = (1n << IPV4_MAX_BITS) - 1n;
const IPV6_ALL_ONES = (1n << IPV6_MAX_BITS) - 1n;
const IPV4_MAPPED_PREFIX = 0xffff00000000n;
const IPV4_MAPPED_MASK = 0xffffffffffffffffffffffff00000000n;

function buildCidr(base: bigint, prefixLen: number, totalBits: bigint): CidrRange {
  const shift = totalBits - BigInt(prefixLen);
  const allOnes = totalBits === IPV4_MAX_BITS ? IPV4_ALL_ONES : IPV6_ALL_ONES;
  const mask = shift === totalBits ? 0n : (allOnes << shift) & allOnes;
  return { base: base & mask, mask };
}

function parseIpv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return null;
  }
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return null;
    }
    value = (value << 8n) | BigInt(octet);
  }
  return value;
}

function parseIpv6Hextets(groupText: string): number[] | null {
  if (groupText === '') {
    return [];
  }
  const tokens = groupText.split(':');
  const hextets: number[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined || token === '') {
      return null;
    }
    if (token.includes('.')) {
      // Embedded IPv4 is only valid as the final token
      if (i !== tokens.length - 1) {
        return null;
      }
      const ipv4 = parseIpv4ToBigInt(token);
      if (ipv4 === null) {
        return null;
      }
      hextets.push(Number((ipv4 >> 16n) & 0xffffn));
      hextets.push(Number(ipv4 & 0xffffn));
    } else {
      if (!/^[0-9a-fA-F]{1,4}$/.test(token)) {
        return null;
      }
      hextets.push(parseInt(token, 16));
    }
  }
  return hextets;
}

function parseIpv6ToBigInt(ip: string): bigint | null {
  const doubleColonIndex = ip.indexOf('::');
  let groups: number[];

  if (doubleColonIndex !== -1) {
    // Only one '::' is permitted in valid IPv6
    if (ip.indexOf('::', doubleColonIndex + 2) !== -1) {
      return null;
    }
    const leftText = ip.slice(0, doubleColonIndex);
    const rightText = ip.slice(doubleColonIndex + 2);
    const left = parseIpv6Hextets(leftText);
    const right = parseIpv6Hextets(rightText);
    if (!left || !right) {
      return null;
    }
    const missing = 8 - (left.length + right.length);
    if (missing < 1) {
      return null;
    }
    groups = [...left, ...Array<number>(missing).fill(0), ...right];
  } else {
    const parsed = parseIpv6Hextets(ip);
    if (!parsed || parsed.length !== 8) {
      return null;
    }
    groups = parsed;
  }

  let value = 0n;
  for (const group of groups) {
    value = (value << 16n) | BigInt(group);
  }
  return value;
}

function ipv4Cidr(cidr: string): CidrRange {
  const [ipStr, prefixStr] = cidr.split('/');
  const ip = ipStr ? parseIpv4ToBigInt(ipStr) : null;
  const prefix = Number(prefixStr);
  if (ip === null || !Number.isInteger(prefix)) {
    throw new Error(`Invalid IPv4 CIDR definition: ${cidr}`);
  }
  return buildCidr(ip, prefix, IPV4_MAX_BITS);
}

function ipv6Cidr(cidr: string): CidrRange {
  const [ipStr, prefixStr] = cidr.split('/');
  const ip = ipStr ? parseIpv6ToBigInt(ipStr) : null;
  const prefix = Number(prefixStr);
  if (ip === null || !Number.isInteger(prefix)) {
    throw new Error(`Invalid IPv6 CIDR definition: ${cidr}`);
  }
  return buildCidr(ip, prefix, IPV6_MAX_BITS);
}

const BLOCKED_IPV4_RANGES: readonly CidrRange[] = [
  ipv4Cidr('0.0.0.0/8'),       // Current network
  ipv4Cidr('10.0.0.0/8'),      // RFC1918 private
  ipv4Cidr('100.64.0.0/10'),   // Carrier-grade NAT (RFC6598)
  ipv4Cidr('127.0.0.0/8'),     // Loopback
  ipv4Cidr('169.254.0.0/16'),  // Link-local & cloud IMDS
  ipv4Cidr('172.16.0.0/12'),   // RFC1918 private
  ipv4Cidr('192.0.0.0/24'),    // IETF protocol assignments
  ipv4Cidr('192.0.2.0/24'),    // TEST-NET-1
  ipv4Cidr('192.168.0.0/16'),  // RFC1918 private
  ipv4Cidr('198.18.0.0/15'),   // Benchmarking
  ipv4Cidr('198.51.100.0/24'), // TEST-NET-2
  ipv4Cidr('203.0.113.0/24'),  // TEST-NET-3
  ipv4Cidr('224.0.0.0/4'),     // Multicast
  ipv4Cidr('240.0.0.0/4'),     // Reserved / broadcast
];

const BLOCKED_IPV6_RANGES: readonly CidrRange[] = [
  ipv6Cidr('::/96'),           // Unspecified (::), loopback (::1), & deprecated IPv4-compatible (::127.0.0.1)
  ipv6Cidr('::ffff:0:0:0/96'), // IPv4-translated (SIIT)
  ipv6Cidr('100::/64'),        // Discard-only
  ipv6Cidr('2001::/32'),       // Teredo tunneling
  ipv6Cidr('2001:2::/48'),     // Benchmarking
  ipv6Cidr('2001:db8::/32'),   // Documentation
  ipv6Cidr('2002::/16'),       // 6to4 tunneling (can encode private IPv4)
  ipv6Cidr('64:ff9b::/96'),    // NAT64
  ipv6Cidr('64:ff9b:1::/48'),  // Local-use NAT64 (RFC 8215)
  ipv6Cidr('fc00::/7'),        // Unique local addresses (includes fd00:ec2::254)
  ipv6Cidr('fe80::/10'),       // Link-local
  ipv6Cidr('ff00::/8'),        // Multicast
];

function isInCidrList(ip: bigint, ranges: readonly CidrRange[]): boolean {
  return ranges.some((range) => (ip & range.mask) === range.base);
}

/**
 * Normalizes bracketed IPv6 literals (e.g. `[::1]`) and checks whether an IP
 * falls inside any private, loopback, link-local, tunneling, or reserved range.
 * Fails closed on malformed IP strings or zone-scoped addresses.
 */
export function isBlockedIp(rawIp: string): boolean {
  const trimmed = rawIp.trim().replace(/^\[(.*)\]$/, '$1');
  if (trimmed === '' || trimmed.includes('%')) {
    return true;
  }

  const version = isIP(trimmed);
  if (version === 4) {
    const ipv4 = parseIpv4ToBigInt(trimmed);
    return ipv4 === null || isInCidrList(ipv4, BLOCKED_IPV4_RANGES);
  }

  if (version === 6) {
    const ipv6 = parseIpv6ToBigInt(trimmed);
    if (ipv6 === null) {
      return true;
    }
    // Unwrap IPv4-mapped IPv6 addresses (::ffff:0:0/96) and verify against IPv4 blocklist
    if ((ipv6 & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX) {
      const embeddedIpv4 = ipv6 & IPV4_ALL_ONES;
      return isInCidrList(embeddedIpv4, BLOCKED_IPV4_RANGES);
    }
    return isInCidrList(ipv6, BLOCKED_IPV6_RANGES);
  }

  return true;
}

const BLOCKED_EXACT_HOSTNAMES = new Set([
  'localhost',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa',
];

/**
 * Checks whether a hostname targets local or internal infrastructure.
 */
export function isBlockedHostname(rawHostname: string): boolean {
  const normalized = rawHostname.trim().toLowerCase().replace(/\.+$/, '');
  if (normalized === '') {
    return true;
  }

  const unbracketed = normalized.replace(/^\[(.*)\]$/, '$1');
  if (isIP(unbracketed) !== 0) {
    return isBlockedIp(unbracketed);
  }

  if (BLOCKED_EXACT_HOSTNAMES.has(normalized)) {
    return true;
  }

  // Block single-label unqualified hostnames (e.g., internal service names like "redis" or "metadata")
  if (!normalized.includes('.')) {
    return true;
  }

  return BLOCKED_HOSTNAME_SUFFIXES.some((suffix) =>
    normalized.endsWith(suffix)
  );
}
