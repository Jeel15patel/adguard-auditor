import { COMPLIANT_SHOPIFY_DTC_PRESET } from '@/lib/presets/compliant-shopify-dtc';
import { PARTIAL_TRACKING_SAAS_PRESET } from '@/lib/presets/partial-tracking-saas';
import { RISKY_AD_LANDING_PRESET } from '@/lib/presets/risky-ad-landing';
import type { AuditPreset } from '@/lib/types/audit';

export const AUDIT_PRESETS: readonly AuditPreset[] = [
  COMPLIANT_SHOPIFY_DTC_PRESET,
  RISKY_AD_LANDING_PRESET,
  PARTIAL_TRACKING_SAAS_PRESET,
];

export function getPresetById(id: string): AuditPreset | undefined {
  return AUDIT_PRESETS.find((preset) => preset.id === id);
}
