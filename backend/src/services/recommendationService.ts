import { AqiCategory } from './aqi/aqiCalculator';
import { HealthProfileInput } from '../models/healthProfileModel';
import { RiskCategory, Symptoms } from '../models/predictionModel';

/**
 * General preventive recommendations, chosen by simple transparent rules from
 * the model-estimated risk, current AQI category, profile and symptoms.
 * They are general guidance, not individual medical advice.
 */

export type RecommendationCategory = 'activity' | 'protection' | 'health' | 'monitoring';

export interface Recommendation {
  id: string;
  category: RecommendationCategory;
  text: string;
}

export interface RecommendationSet {
  headline: string;
  items: Recommendation[];
  seekCareNotice: string | null;
  disclaimer: string;
}

export const DISCLAIMER =
  'This system provides an environmental and respiratory-risk estimate for educational/informational purposes. ' +
  'It is not a medical diagnosis and should not replace professional medical advice.';

const BY_RISK: Record<RiskCategory, { headline: string; items: Recommendation[] }> = {
  low: {
    headline: 'Low estimated risk',
    items: [
      { id: 'low-activity', category: 'activity', text: 'Normal outdoor activity is generally reasonable.' },
      { id: 'low-monitor', category: 'monitoring', text: 'Continue monitoring air quality, especially if conditions change.' },
    ],
  },
  moderate: {
    headline: 'Moderate estimated risk',
    items: [
      { id: 'mod-exposure', category: 'activity', text: 'Consider reducing prolonged outdoor exposure during periods of poor air quality.' },
      { id: 'mod-monitor', category: 'monitoring', text: 'Monitor your symptoms and note when they occur.' },
    ],
  },
  high: {
    headline: 'High estimated risk',
    items: [
      { id: 'high-activity', category: 'activity', text: 'Consider limiting strenuous outdoor activity when pollution is high.' },
      { id: 'high-indoor', category: 'activity', text: 'On high-pollution days, prefer indoor exercise.' },
      { id: 'high-advice', category: 'health', text: 'Follow any existing medical advice from your healthcare professional.' },
    ],
  },
  very_high: {
    headline: 'Very high estimated risk',
    items: [
      { id: 'vh-exposure', category: 'activity', text: 'Avoid unnecessary prolonged exposure to polluted outdoor air.' },
      { id: 'vh-advice', category: 'health', text: 'Seek professional medical advice if concerning respiratory symptoms occur.' },
      { id: 'vh-existing', category: 'health', text: 'Follow any existing medical advice from your healthcare professional.' },
    ],
  },
};

const POOR_OR_WORSE: AqiCategory[] = ['poor', 'very_poor', 'severe'];

export function buildRecommendations(input: {
  riskCategory: RiskCategory;
  aqiCategory: AqiCategory | null;
  profile: HealthProfileInput;
  symptoms: Symptoms;
}): RecommendationSet {
  const { riskCategory, aqiCategory, profile, symptoms } = input;
  const base = BY_RISK[riskCategory];
  const items = [...base.items];
  const elevatedRisk = riskCategory === 'high' || riskCategory === 'very_high';

  if (aqiCategory && POOR_OR_WORSE.includes(aqiCategory)) {
    items.push(
      { id: 'aqi-windows', category: 'protection', text: 'Keep windows closed during the most polluted hours of the day.' },
      { id: 'aqi-mask', category: 'protection', text: 'If you need to be outdoors for long periods, a well-fitting N95/FFP2 respirator can reduce the particles you inhale.' },
    );
  }
  if (aqiCategory === 'moderate' || (aqiCategory && POOR_OR_WORSE.includes(aqiCategory))) {
    items.push({ id: 'aqi-timing', category: 'activity', text: 'Check the hourly pattern in Analytics and plan outdoor activities for lower-pollution hours.' });
  }
  if ((profile.hasAsthma || profile.hasCopd) && riskCategory !== 'low') {
    items.push({ id: 'profile-medication', category: 'health', text: 'Keep any medication prescribed for your condition accessible, as advised by your doctor.' });
  }
  if (profile.smokingStatus === 'current') {
    items.push({ id: 'profile-smoking', category: 'health', text: 'Smoking adds to respiratory strain. Quitting support is available through healthcare providers and national quitlines.' });
  }
  if ((profile.occupationExposure === 'outdoor' || profile.occupationExposure === 'industrial') && elevatedRisk) {
    items.push({ id: 'profile-work', category: 'protection', text: 'If your work involves outdoor or industrial exposure, ask about protective equipment on high-pollution days.' });
  }

  // Safety notice that applies regardless of the model's estimate.
  const seekCareNotice = symptoms.shortnessOfBreath && symptoms.chestDiscomfort
    ? 'You reported both shortness of breath and chest discomfort. These symptoms should be checked by a healthcare professional promptly. If they are severe or came on suddenly, seek emergency care.'
    : null;

  return { headline: base.headline, items, seekCareNotice, disclaimer: DISCLAIMER };
}
