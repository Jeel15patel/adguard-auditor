import { beforeEach, describe, expect, it } from 'vitest';

import { runAudit } from '@/lib/auditor';
import { serializeAuditToJson } from '@/lib/export/json';
import { formatAuditToMarkdown } from '@/lib/export/markdown';
import { AUDIT_PRESETS } from '@/lib/presets';
import {
  AUDIT_HISTORY_STORAGE_KEY,
  clearAuditHistory,
  loadAuditHistory,
  MAX_HISTORY_ENTRIES,
  removeAuditFromHistory,
  saveAuditToHistory,
} from '@/lib/storage/history';
import { AuditResultSchema } from '@/lib/validation/audit-request';

describe('exporters and localStorage history', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('serializes valid JSON and structured Markdown reports', () => {
    const preset = AUDIT_PRESETS[0]!;
    const result = runAudit({
      mode: 'html',
      html: preset.html,
      target: preset.sourceLabel,
      presetId: preset.id,
    });

    const jsonText = serializeAuditToJson(result);
    const parsed = AuditResultSchema.safeParse(JSON.parse(jsonText));
    expect(parsed.success).toBe(true);

    const markdown = formatAuditToMarkdown(result);
    expect(markdown).toContain('# AdGuard Audit Report');
    expect(markdown).toContain(preset.sourceLabel);
    expect(markdown).toContain('## Pillar Score Breakdown');
    expect(markdown).toContain('## Detected Pixels & Platforms');
    expect(markdown).toContain('G-9XK2LMN123');
    expect(markdown).toContain('148290341827364');
  });

  it('persists, caps at 20, deletes, and clears history entries safely', () => {
    const preset = AUDIT_PRESETS[0]!;
    for (let i = 0; i < MAX_HISTORY_ENTRIES + 3; i += 1) {
      const entry = runAudit({
        mode: 'html',
        html: preset.html,
        target: `https://store-${i}.example.com`,
      });
      saveAuditToHistory(entry);
    }

    const loaded = loadAuditHistory();
    expect(loaded).toHaveLength(MAX_HISTORY_ENTRIES);
    expect(loaded[0]?.metadata.target).toBe(
      `https://store-${MAX_HISTORY_ENTRIES + 2}.example.com`
    );

    const firstId = loaded[0]!.id;
    const afterRemove = removeAuditFromHistory(firstId);
    expect(afterRemove).toHaveLength(MAX_HISTORY_ENTRIES - 1);
    expect(afterRemove.some((item) => item.id === firstId)).toBe(false);

    clearAuditHistory();
    expect(loadAuditHistory()).toEqual([]);
  });

  it('returns empty list when localStorage contains corrupted JSON', () => {
    window.localStorage.setItem(AUDIT_HISTORY_STORAGE_KEY, '{corrupt');
    expect(loadAuditHistory()).toEqual([]);

    window.localStorage.setItem(
      AUDIT_HISTORY_STORAGE_KEY,
      JSON.stringify([{ bad: true }])
    );
    expect(loadAuditHistory()).toEqual([]);
  });
});
