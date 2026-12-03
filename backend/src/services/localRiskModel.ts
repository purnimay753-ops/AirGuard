/**
 * Runs the exported risk model (backend/src/ml/riskModel.json) directly in Node.js.
 *
 * The model is trained in Python (ml/train.py) and exported by ml/export_model.py.
 * This file re-implements exactly the same steps as the scikit-learn pipeline:
 *
 *   raw inputs → derived features (FeatureEngineer)
 *              → clip outliers → fill missing values → standardise   (numeric)
 *              → fill missing values                                  (yes/no)
 *              → fill → ordinal code → standardise                    (activity level)
 *              → fill → one-hot                                       (gender, smoking, occupation)
 *              → drop constant columns → logistic regression (softmax)
 *
 * tests/riskModelParity.test.ts checks the results against Python's outputs.
 */
import exported from '../ml/riskModel.json';
import type { MlFeatures, MlPrediction } from './mlClient';
import type { ExplanationFactor, RiskCategory } from '../models/predictionModel';

interface ExportedModel {
  format: string;
  model_version: string;
  classes: RiskCategory[];
  decision_rule: 'argmax' | 'score_band';
  risk_score: { anchors: Record<RiskCategory, number>; bands: Record<RiskCategory, [number, number]> };
  reference_values: Record<string, number | string>;
  numeric: { columns: string[]; lower: number[]; upper: number[]; median: number[]; mean: number[]; scale: number[] };
  binary: { columns: string[]; fill: number[] };
  ordinal: { column: string; fill: string; categories: string[]; mean: number; scale: number }[];
  nominal: { column: string; fill: string; categories: string[] }[];
  selected: boolean[];
  coefficients: number[][];
  intercepts: number[];
  explanation: {
    groups: { key: string; label: string; columns: string[]; unit: string }[];
    min_log_odds: number;
    top_k: number;
    method: string;
    reference_description: string;
    note: string;
    cough_labels: Record<string, string>;
  };
  model_card: Record<string, unknown>;
}

export const MODEL = exported as unknown as ExportedModel;
if (MODEL.format !== 'airguard-linear-v1') throw new Error(`Unsupported model export format: ${MODEL.format}`);

const DISCLAIMER = 'This is a model-estimated respiratory health risk for educational/informational purposes. ' +
  'It is not a medical diagnosis and should not replace professional medical advice.';

type RawValue = number | string | boolean | null | undefined;
type RawRecord = Record<string, RawValue>;
/** One row as the pipeline sees it: numbers (NaN = missing) and category strings (null = missing). */
type Row = Record<string, number | string | null>;

const CATEGORY_COLUMNS = new Set([...MODEL.ordinal.map((o) => o.column), ...MODEL.nominal.map((n) => n.column)]);
const HISTORY = ['has_asthma', 'has_copd', 'has_allergies', 'prior_respiratory_issues'];
const SYMPTOMS = ['cough_frequency', 'shortness_of_breath', 'wheezing', 'chest_discomfort', 'recent_symptoms'];
const YES_NO = new Set([...HISTORY, 'shortness_of_breath', 'wheezing', 'chest_discomfort', 'recent_symptoms']);

const toNumber = (v: RawValue): number =>
  v === null || v === undefined || v === '' ? NaN : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v);

/** Equivalent of RiskModel.to_frame(): numbers for numeric/binary columns, strings for categories. */
function toRow(record: RawRecord): Row {
  const row: Row = {};
  for (const column of [...MODEL.numeric.columns.slice(0, 13), ...MODEL.binary.columns]) row[column] = toNumber(record[column]);
  for (const column of CATEGORY_COLUMNS) {
    const v = record[column];
    row[column] = v === null || v === undefined || v === '' ? null : String(v);
  }
  return row;
}

/** pandas sum(min_count=1): NaN only if every value is missing. */
function sumMinCount1(values: number[]): number {
  const present = values.filter((v) => !Number.isNaN(v));
  return present.length === 0 ? NaN : present.reduce((a, b) => a + b, 0);
}

/** Port of FeatureEngineer.transform (ml/src/features.py). */
function engineer(row: Row): Row {
  const n = (c: string) => row[c] as number;
  const pm25 = n('pm25');
  const pm10 = n('pm10');
  const aqi = n('aqi');
  const ratio = pm10 > 0 ? pm25 / pm10 : NaN;
  return {
    ...row,
    pm25_exposure: (pm25 * n('outdoor_hours_per_day')) / 24,
    respiratory_history_count: sumMinCount1(HISTORY.map(n)),
    symptom_score: sumMinCount1(SYMPTOMS.map(n)),
    pm_fine_ratio: Number.isNaN(ratio) ? NaN : Math.min(1.5, Math.max(0, ratio)),
    stagnation_index: 1 / (Math.max(n('wind_speed_ms'), 0) + 0.5),
    smoker_x_pm25: row.smoking_status === 'current' ? pm25 : 0,
    aqi_band: Number.isNaN(aqi) ? NaN : [50, 100, 200, 300, 400].filter((limit) => aqi > limit).length,
  };
}

/** Port of the ColumnTransformer + VarianceThreshold: returns the model's input vector. */
function transform(row: Row): number[] {
  const out: number[] = [];
  const { numeric, binary } = MODEL;
  numeric.columns.forEach((column, i) => {
    let v = row[column] as number;
    if (!Number.isNaN(v)) v = Math.min(numeric.upper[i], Math.max(numeric.lower[i], v));
    if (Number.isNaN(v)) v = numeric.median[i];
    out.push((v - numeric.mean[i]) / numeric.scale[i]);
  });
  binary.columns.forEach((column, i) => {
    const v = row[column] as number;
    out.push(Number.isNaN(v) ? binary.fill[i] : v);
  });
  for (const o of MODEL.ordinal) {
    const value = (row[o.column] as string | null) ?? o.fill;
    out.push((o.categories.indexOf(value) - o.mean) / o.scale); // unknown category → code -1, as in training
  }
  for (const nom of MODEL.nominal) {
    const value = (row[nom.column] as string | null) ?? nom.fill;
    for (const category of nom.categories) out.push(value === category ? 1 : 0);
  }
  return out.filter((_, i) => MODEL.selected[i]);
}

/** Multinomial logistic regression: softmax(W·x + b). */
function predictProba(row: Row): number[] {
  const x = transform(engineer(row));
  const logits = MODEL.coefficients.map((w, k) => w.reduce((sum, wi, i) => sum + wi * x[i], MODEL.intercepts[k]));
  const max = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
}

const riskScore = (p: number[]) => p.reduce((sum, pk, k) => sum + pk * MODEL.risk_score.anchors[MODEL.classes[k]], 0);

function decide(p: number[], score: number): number {
  if (MODEL.decision_rule === 'argmax') return p.indexOf(Math.max(...p));
  const upperLimits = MODEL.classes.slice(0, -1).map((c) => MODEL.risk_score.bands[c][1]);
  return upperLimits.filter((limit) => score > limit).length;
}

// ---------- Python-compatible rounding/formatting (round-half-to-even on exact ties) ----------
function pyRound(x: number, digits = 0): number {
  const m = 10 ** digits;
  const y = x * m;
  if (Number.isInteger(y * 2) && !Number.isInteger(y)) {
    const down = Math.floor(y);
    return (down % 2 === 0 ? down : down + 1) / m;
  }
  return Math.round(y) / m;
}

function pyFixed(x: number, digits: number): string {
  const y = x * 10 ** digits;
  if (Number.isInteger(y * 2) && !Number.isInteger(y)) return pyRound(x, digits).toFixed(digits);
  return x.toFixed(digits);
}

function formatValue(column: string, value: number | string, unit: string): string {
  if (column === 'cough_frequency') return MODEL.explanation.cough_labels[String(Math.trunc(value as number))] ?? String(value);
  if (YES_NO.has(column)) return Number(value) >= 0.5 ? 'yes' : 'no';
  if (typeof value === 'string') return value.replace(/_/g, ' ');
  const text = Math.abs(value) >= 10 || value === Math.trunc(value) ? pyFixed(value, 0) : pyFixed(value, 1);
  return `${text} ${unit}`.trim();
}

const isMissing = (v: number | string | null) => v === null || (typeof v === 'number' && Number.isNaN(v));

function differs(row: Row, columns: string[]): boolean {
  return columns.some((c) => {
    const value = row[c];
    const ref = MODEL.reference_values[c];
    if (isMissing(value)) return false;
    return typeof ref === 'string' ? String(value) !== ref : Math.abs(Number(value) - Number(ref)) > 1e-9;
  });
}

/** Log-odds of elevated risk (high or very high), summing each side separately for precision. */
function elevatedLogOdds(p: number[]): number {
  const split = MODEL.classes.indexOf('high');
  const up = Math.max(p.slice(split).reduce((a, b) => a + b, 0), 1e-300);
  const down = Math.max(p.slice(0, split).reduce((a, b) => a + b, 0), 1e-300);
  return Math.log(up) - Math.log(down);
}

/** Port of explain_prediction (ml/src/explain.py): group occlusion against the reference profile. */
function explain(row: Row) {
  const { explanation } = MODEL;
  const actualP = predictProba(row);
  const actualScore = riskScore(actualP);
  const actualLogOdds = elevatedLogOdds(actualP);
  const referenceRow: Row = { ...MODEL.reference_values };
  const referenceScore = riskScore(predictProba(referenceRow));

  const raw: { group: ExportedModel['explanation']['groups'][number]; effect: number; scoreChange: number }[] = [];
  for (const group of explanation.groups.filter((g) => differs(row, g.columns))) {
    const variant: Row = { ...row };
    for (const c of group.columns) if (!isMissing(row[c])) variant[c] = MODEL.reference_values[c];
    const p = predictProba(variant);
    const effect = actualLogOdds - elevatedLogOdds(p);
    if (Math.abs(effect) >= explanation.min_log_odds) raw.push({ group, effect, scoreChange: actualScore - riskScore(p) });
  }
  const total = raw.reduce((sum, r) => sum + Math.abs(r.effect), 0) || 1;

  const factors: ExplanationFactor[] = raw.map(({ group, effect, scoreChange }) => {
    const present = group.columns.filter((c) => !isMissing(row[c]));
    const values = present.map((c) => formatValue(c, row[c] as number | string, group.unit)).join(', ');
    const typical = present.map((c) => formatValue(c, MODEL.reference_values[c], group.unit)).join(', ');
    const direction = effect > 0 ? 'increased' : 'decreased';
    const share = pyRound((100 * Math.abs(effect)) / total);
    const points = Math.abs(scoreChange) >= 0.5 ? `, changing the score by ${scoreChange >= 0 ? '+' : ''}${pyFixed(scoreChange, 1)} points` : '';
    return {
      key: group.key,
      label: group.label,
      log_odds_effect: pyRound(effect, 3),
      share_percent: share,
      score_change: pyRound(scoreChange, 1),
      direction,
      value: values,
      reference_value: typical,
      statement: `${group.label}: ${values} (reference: ${typical}) ${direction} the model's estimate (${share}% of the explained effect${points}).`,
    };
  });
  factors.sort((a, b) => Math.abs(b.log_odds_effect) - Math.abs(a.log_odds_effect)); // stable, like Python's sort

  return {
    method: explanation.method,
    reference_score: pyRound(referenceScore, 1),
    reference_description: explanation.reference_description,
    top_factors: factors.slice(0, explanation.top_k),
    note: explanation.note,
  };
}

export function predictLocal(record: RawRecord): Omit<MlPrediction, 'explanation' | 'disclaimer'> & { probabilitiesRaw: number[] } {
  const p = predictProba(toRow(record));
  const score = riskScore(p);
  return {
    risk_score: pyRound(score, 1),
    risk_category: MODEL.classes[decide(p, score)],
    probabilities: Object.fromEntries(MODEL.classes.map((c, k) => [c, pyRound(p[k], 4)])) as Record<RiskCategory, number>,
    model_version: MODEL.model_version,
    probabilitiesRaw: p,
  };
}

export function predictLocalWithExplanation(features: MlFeatures | RawRecord): MlPrediction {
  const record = features as unknown as RawRecord;
  const { probabilitiesRaw: _raw, ...prediction } = predictLocal(record);
  return { ...prediction, explanation: explain(toRow(record)), disclaimer: DISCLAIMER };
}

/** Internal steps, exposed for the parity tests and debugging. */
export const internals = { toRow, engineer, transform, predictProba };
