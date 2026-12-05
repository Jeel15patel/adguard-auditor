import { describe, expect, it } from 'vitest';

import { isBlockedHostname, isBlockedIp } from '@/lib/security/ip-validator';

describe('ip-validator', () => {
  it('blocks private, loopback, link-local, CGNAT, and reserved IPv4 addresses', () => {
    const blockedIpv4 = [
      '0.0.0.0',
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '10.255.0.8',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.0.1',
      '192.168.1.254',
      '169.254.169.254',
      '100.64.0.1',
      '100.127.255.254',
      '192.0.2.1',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255',
    ];

    for (const ip of blockedIpv4) {
      expect(isBlockedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
  });

  it('blocks restricted IPv6 ranges and IPv4-mapped IPv6 bypasses', () => {
    const blockedIpv6 = [
      '::',
      '::1',
      '[::1]',
      'fc00::1',
      'fd00:ec2::254',
      'fe80::1',
      'fe80::1%eth0',
      'ff02::1',
      '2002:7f00:0001::',
      '2001:db8::1',
      '2001:2::1',
      '64:ff9b:1::1',
      '::127.0.0.1',
      '::169.254.169.254',
      '::ffff:0:127.0.0.1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:7f00:1',
      '::ffff:10.0.0.5',
    ];

    for (const ip of blockedIpv6) {
      expect(isBlockedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
  });

  it('allows public routable IPv4 and IPv6 addresses', () => {
    const allowed = [
      '93.184.216.34',
      '1.1.1.1',
      '8.8.8.8',
      '172.32.0.1',
      '100.128.0.1',
      '192.169.1.1',
      '2606:2800:220:1:248:1893:25c8:1946',
      '::ffff:93.184.216.34',
    ];

    for (const ip of allowed) {
      expect(isBlockedIp(ip), `Expected ${ip} to be allowed`).toBe(false);
    }
  });

  it('blocks malformed IP strings and internal hostnames', () => {
    expect(isBlockedIp('')).toBe(true);
    expect(isBlockedIp('not-an-ip')).toBe(true);

    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('sub.localhost')).toBe(true);
    expect(isBlockedHostname('printer.local')).toBe(true);
    expect(isBlockedHostname('db.internal')).toBe(true);
    expect(isBlockedHostname('metadata.google.internal')).toBe(true);
    expect(isBlockedHostname('redis')).toBe(true);
    expect(isBlockedHostname('metadata')).toBe(true);
    expect(isBlockedHostname('127.0.0.1')).toBe(true);
    expect(isBlockedHostname('shop.example.com')).toBe(false);
  });
});
