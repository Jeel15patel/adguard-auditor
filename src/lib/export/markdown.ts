import type { AuditCategoryId, AuditCheck, AuditResult } from '@/lib/types/audit';

const STATUS_BADGE: Record<AuditCheck['status'], string> = {
  fail: 'FAIL',
  warn: 'WARN',
  pass: 'PASS',
};

const CATEGORY_ORDER: readonly AuditCategoryId[] = [
  'tracking',
  'compliance',
  'seo',
  'performance',
];

function formatVerdictLabel(verdict: AuditResult['verdict']): string {
  switch (verdict) {
    case 'ad-ready':
      return 'Ad-Ready';
    case 'needs-attention':
      return 'Needs Attention';
    case 'high-risk':
      return 'High Risk';
  }
}

export function formatAuditToMarkdown(result: AuditResult): string {
  const lines: string[] = [
    `# AdGuard Audit Report`,
    '',
    `- **Target:** \`${result.metadata.target}\``,
    `- **Mode:** \`${result.mode}\``,
    `- **Overall Score:** **${result.overallScore}/100** (Grade **${result.grade}** — ${formatVerdictLabel(result.verdict)})`,
    `- **Shopify Detected:** ${result.metadata.isShopifyDetected ? 'Yes' : 'No'}`,
    `- **Audited At:** ${result.metadata.auditedAt}`,
    '',
    `## Pillar Score Breakdown`,
    '',
    `| Pillar | Weight | Score | Weighted Contribution | Pass / Warn / Fail |`,
    `| --- | ---: | ---: | ---: | --- |`,
  ];

  for (const categoryId of CATEGORY_ORDER) {
    const category = result.categories[categoryId];
    lines.push(
      `| ${category.label} | ${Math.round(category.weight * 100)}% | ${category.score}/100 | ${category.weightedContribution} | ${category.counts.pass} pass · ${category.counts.warn} warn · ${category.counts.fail} fail |`
    );
  }

  lines.push('', `## Detected Pixels & Platforms`, '');

  if (result.pixels.length === 0) {
    lines.push('_No tracking pixels or analytics containers were detected._');
  } else {
    lines.push(
      `| Vendor | Identifier | Status | Method | Occurrences | JS Inits |`,
      `| --- | --- | --- | --- | ---: | ---: |`
    );
    for (const pixel of result.pixels) {
      lines.push(
        `| ${pixel.vendor} | \`${pixel.id}\` | ${pixel.status} | ${pixel.detectionMethod} | ${pixel.occurrences} | ${pixel.jsInitCount} |`
      );
    }
  }

  if (result.pageSpeed.status === 'ok') {
    lines.push(
      '',
      `## Live PageSpeed Insights (Mobile)`,
      '',
      `- **Performance Score:** ${result.pageSpeed.performanceScore ?? 'N/A'}/100`,
      `- **Accessibility Score:** ${result.pageSpeed.accessibilityScore ?? 'N/A'}/100`,
      `- **SEO Score:** ${result.pageSpeed.seoScore ?? 'N/A'}/100`,
      `- **LCP:** ${result.pageSpeed.lcpMs !== undefined ? `${result.pageSpeed.lcpMs} ms` : 'N/A'}`,
      `- **CLS:** ${result.pageSpeed.cls ?? 'N/A'}`,
      `- **FCP:** ${result.pageSpeed.fcpMs !== undefined ? `${result.pageSpeed.fcpMs} ms` : 'N/A'}`,
      `- **TTFB:** ${result.pageSpeed.ttfbMs !== undefined ? `${result.pageSpeed.ttfbMs} ms` : 'N/A'}`,
      `- **TBT:** ${result.pageSpeed.tbtMs !== undefined ? `${result.pageSpeed.tbtMs} ms` : 'N/A'}`,
      `- **INP:** ${result.pageSpeed.inpMs !== undefined ? `${result.pageSpeed.inpMs} ms` : 'N/A'}`
    );
  } else {
    lines.push(
      '',
      `## Live PageSpeed Insights`,
      '',
      `- **Status:** ${result.pageSpeed.status} (${result.pageSpeed.reason ?? 'Unavailable'})`
    );
  }

  lines.push('', `## Detailed Checks`, '');

  const severityRank: Record<AuditCheck['status'], number> = {
    fail: 0,
    warn: 1,
    pass: 2,
  };

  for (const categoryId of CATEGORY_ORDER) {
    const category = result.categories[categoryId];
    lines.push(`### ${category.label} (${category.score}/100)`, '');
    const sortedChecks = [...category.checks].sort(
      (a, b) => severityRank[a.status] - severityRank[b.status]
    );
    for (const check of sortedChecks) {
      lines.push(
        `- **[${STATUS_BADGE[check.status]}] ${check.title}** (${check.earnedPoints}/${check.maxPoints} pts): ${check.summary}`
      );
      if (check.evidence.length > 0) {
        lines.push(`  - Evidence: ${check.evidence.map((e) => `\`${e}\``).join('; ')}`);
      }
      if (check.status !== 'pass') {
        lines.push(`  - Fix: ${check.remediation}`);
      }
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
