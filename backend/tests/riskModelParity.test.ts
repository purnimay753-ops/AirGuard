/**
 * The Node.js model must give the same results as the Python pipeline it was
 * exported from. Fixture produced by `python ml/export_model.py`.
 */
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/riskModelParity.json';
import { MODEL, predictLocal, predictLocalWithExplanation } from '../src/services/localRiskModel';

type Case = { input: Record<string, number | string | null>; probabilities: number[]; expected: Record<string, any> };
const cases = (fixture as { model_version: string; cases: Case[] }).cases;

describe('exported risk model parity with Python', () => {
  it('uses the same model version as the fixture', () => {
    expect(MODEL.model_version).toBe(fixture.model_version);
  });

  it(`reproduces raw probabilities for all ${cases.length} cases (|Δ| < 1e-9)`, () => {
    let maxDiff = 0;
    for (const c of cases) {
      const p = predictLocal(c.input).probabilitiesRaw;
      p.forEach((v, k) => { maxDiff = Math.max(maxDiff, Math.abs(v - c.probabilities[k])); });
    }
    expect(maxDiff).toBeLessThan(1e-9);
  });

  it('reproduces score, category and rounded probabilities exactly', () => {
    for (const c of cases) {
      const { probabilitiesRaw: _raw, ...result } = predictLocal(c.input);
      expect(result.risk_category).toBe(c.expected.risk_category);
      expect(result.risk_score).toBeCloseTo(c.expected.risk_score, 6);
      for (const [k, v] of Object.entries(c.expected.probabilities)) {
        expect(result.probabilities[k as keyof typeof result.probabilities]).toBeCloseTo(v as number, 6);
      }
    }
  });

  it('reproduces explanations (factors, order, values and wording)', () => {
    const explained = cases.filter((c) => c.expected.explanation);
    expect(explained.length).toBeGreaterThan(20);
    for (const c of explained) {
      const ours = predictLocalWithExplanation(c.input).explanation;
      const theirs = c.expected.explanation;
      expect(ours.reference_score).toBeCloseTo(theirs.reference_score, 6);
      expect(ours.top_factors.map((f) => f.key)).toEqual(theirs.top_factors.map((f: any) => f.key));
      ours.top_factors.forEach((f, i) => {
        const t = theirs.top_factors[i];
        expect(f.direction).toBe(t.direction);
        expect(f.share_percent).toBe(t.share_percent);
        expect(f.log_odds_effect).toBeCloseTo(t.log_odds_effect, 6);
        expect(f.score_change).toBeCloseTo(t.score_change, 6);
        expect(f.statement).toBe(t.statement);
      });
    }
  });
});
