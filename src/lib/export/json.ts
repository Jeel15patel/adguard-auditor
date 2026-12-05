import type { AuditResult } from '@/lib/types/audit';

export function serializeAuditToJson(result: AuditResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}
