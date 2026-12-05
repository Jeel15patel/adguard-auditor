import { describe, expect, it } from 'vitest';

import {
  buildCategoryScore,
  CATEGORY_DEFINITIONS,
  computeOverallScore,
  createAuditCheck,
  resolveGradeAndVerdict,
} from '@/lib/auditor/scoring';
import type { AuditCategoryId, CategoryScore } from '@/lib/types/audit';

describe('scoring', () => {
  it('sums category weights to 1.00 and computes deterministic point awards', () => {
    const totalWeight = Object.values(CATEGORY_DEFINITIONS).reduce(
      (sum, def) => sum + def.weight,
      0
    );
    expect(Number(totalWeight.toFixed(4))).toBe(1);

    const pass = createAuditCheck({
      id: 'c1',
      category: 'tracking',
      title: 'Pass',
      status: 'pass',
      maxPoints: 60,
      summary: 'ok',
      evidence: [],
      remediation: '',
    });
    const warn = createAuditCheck({
      id: 'c2',
      category: 'tracking',
      title: 'Warn',
      status: 'warn',
      maxPoints: 20,
      summary: 'warn',
      evidence: [],
      remediation: '',
    });
    const fail = createAuditCheck({
      id: 'c3',
      category: 'tracking',
      title: 'Fail',
      status: 'fail',
      maxPoints: 20,
      summary: 'fail',
      evidence: [],
      remediation: '',
    });

    expect(pass.earnedPoints).toBe(60);
    expect(warn.earnedPoints).toBe(10);
    expect(fail.earnedPoints).toBe(0);

    const category = buildCategoryScore('tracking', [pass, warn, fail]);
    expect(category.score).toBe(70);
    expect(category.counts).toEqual({ pass: 1, warn: 1, fail: 1 });
    expect(category.weightedContribution).toBe(21);
  });

  it('computes overall weighted score and maps grade/verdict boundaries', () => {
    const makeCategory = (id: AuditCategoryId, score: number): CategoryScore => ({
      id,
      label: id,
      weight: CATEGORY_DEFINITIONS[id].weight,
      score,
      earnedPoints: score,
      maxPoints: 100,
      weightedContribution: Number(
        (score * CATEGORY_DEFINITIONS[id].weight).toFixed(2)
      ),
      counts: { pass: 1, warn: 0, fail: 0 },
      checks: [],
    });

    const overall = computeOverallScore({
      tracking: makeCategory('tracking', 100),
      compliance: makeCategory('compliance', 80),
      seo: makeCategory('seo', 70),
      performance: makeCategory('performance', 50),
    });
    // 100*0.3 + 80*0.3 + 70*0.2 + 50*0.2 = 30 + 24 + 14 + 10 = 78
    expect(overall).toBe(78);

    expect(resolveGradeAndVerdict(90)).toEqual({ grade: 'A', verdict: 'ad-ready' });
    expect(resolveGradeAndVerdict(89)).toEqual({ grade: 'B', verdict: 'ad-ready' });
    expect(resolveGradeAndVerdict(80)).toEqual({ grade: 'B', verdict: 'ad-ready' });
    expect(resolveGradeAndVerdict(79)).toEqual({ grade: 'C', verdict: 'needs-attention' });
    expect(resolveGradeAndVerdict(65)).toEqual({ grade: 'C', verdict: 'needs-attention' });
    expect(resolveGradeAndVerdict(64)).toEqual({ grade: 'D', verdict: 'needs-attention' });
    expect(resolveGradeAndVerdict(50)).toEqual({ grade: 'D', verdict: 'needs-attention' });
    expect(resolveGradeAndVerdict(49)).toEqual({ grade: 'F', verdict: 'high-risk' });
    expect(resolveGradeAndVerdict(0)).toEqual({ grade: 'F', verdict: 'high-risk' });
  });
});
