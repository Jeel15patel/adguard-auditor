import type {
  AuditCategoryId,
  AuditCheck,
  AuditCheckStatus,
  AuditGrade,
  AuditVerdict,
  CategoryScore,
  FixSnippet,
} from '@/lib/types/audit';

export const CATEGORY_DEFINITIONS: Record<
  AuditCategoryId,
  { label: string; weight: number }
> = {
  tracking: { label: 'Tracking & Pixels', weight: 0.3 },
  compliance: { label: 'Ad Compliance & Trust', weight: 0.3 },
  seo: { label: 'Mobile, SEO & OpenGraph', weight: 0.2 },
  performance: { label: 'Performance & A11y Hints', weight: 0.2 },
};

export interface CreateCheckInput {
  id: string;
  category: AuditCategoryId;
  title: string;
  status: AuditCheckStatus;
  maxPoints: number;
  summary: string;
  evidence: string[];
  remediation: string;
  fixSnippet?: FixSnippet;
}

export function createAuditCheck(input: CreateCheckInput): AuditCheck {
  const earnedPoints =
    input.status === 'pass'
      ? input.maxPoints
      : input.status === 'warn'
        ? input.maxPoints * 0.5
        : 0;

  return {
    ...input,
    earnedPoints,
  };
}

export function buildCategoryScore(
  id: AuditCategoryId,
  checks: AuditCheck[]
): CategoryScore {
  const config = CATEGORY_DEFINITIONS[id];
  let earnedPoints = 0;
  let maxPoints = 0;
  const counts = { pass: 0, warn: 0, fail: 0 };

  for (const check of checks) {
    earnedPoints += check.earnedPoints;
    maxPoints += check.maxPoints;
    counts[check.status] += 1;
  }

  const score =
    maxPoints > 0 ? Math.round((earnedPoints / maxPoints) * 100) : 0;
  const weightedContribution = Number((score * config.weight).toFixed(2));

  return {
    id,
    label: config.label,
    weight: config.weight,
    score,
    earnedPoints,
    maxPoints,
    weightedContribution,
    counts,
    checks,
  };
}

export function computeOverallScore(
  categories: Record<AuditCategoryId, CategoryScore>
): number {
  const weightedTotal = Object.values(categories).reduce(
    (sum, category) => sum + category.score * category.weight,
    0
  );
  return Math.min(100, Math.max(0, Math.round(weightedTotal)));
}

export function resolveGradeAndVerdict(overallScore: number): {
  grade: AuditGrade;
  verdict: AuditVerdict;
} {
  if (overallScore >= 90) {
    return { grade: 'A', verdict: 'ad-ready' };
  }
  if (overallScore >= 80) {
    return { grade: 'B', verdict: 'ad-ready' };
  }
  if (overallScore >= 65) {
    return { grade: 'C', verdict: 'needs-attention' };
  }
  if (overallScore >= 50) {
    return { grade: 'D', verdict: 'needs-attention' };
  }
  return { grade: 'F', verdict: 'high-risk' };
}
