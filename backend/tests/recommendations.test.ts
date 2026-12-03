import { describe, expect, it } from 'vitest';
import { HealthProfileInput } from '../src/models/healthProfileModel';
import { buildRecommendations } from '../src/services/recommendationService';

const profile: HealthProfileInput = {
  age: 30, gender: 'female', smokingStatus: 'never', activityLevel: 'moderate', occupationExposure: 'indoor',
  outdoorHoursPerDay: 1, hasAsthma: false, hasCopd: false, hasAllergies: false, priorRespiratoryIssues: false,
};
const noSymptoms = { coughFrequency: 0, shortnessOfBreath: false, wheezing: false, chestDiscomfort: false, recentSymptoms: false };
const ids = (r: ReturnType<typeof buildRecommendations>) => r.items.map((i) => i.id);

describe('recommendations', () => {
  it('gives baseline guidance for low risk in good air', () => {
    const r = buildRecommendations({ riskCategory: 'low', aqiCategory: 'good', profile, symptoms: noSymptoms });
    expect(ids(r)).toEqual(['low-activity', 'low-monitor']);
    expect(r.seekCareNotice).toBeNull();
    expect(r.disclaimer).toMatch(/not a medical diagnosis/);
  });

  it('adds protection advice when AQI is poor or worse', () => {
    const r = buildRecommendations({ riskCategory: 'moderate', aqiCategory: 'very_poor', profile, symptoms: noSymptoms });
    expect(ids(r)).toEqual(expect.arrayContaining(['aqi-windows', 'aqi-mask', 'aqi-timing']));
  });

  it('personalises for conditions, smoking and occupation', () => {
    const r = buildRecommendations({
      riskCategory: 'high', aqiCategory: 'moderate',
      profile: { ...profile, hasAsthma: true, smokingStatus: 'current', occupationExposure: 'outdoor' },
      symptoms: noSymptoms,
    });
    expect(ids(r)).toEqual(expect.arrayContaining(['profile-medication', 'profile-smoking', 'profile-work']));
  });

  it('always shows a seek-care notice for breathlessness with chest discomfort, even at low risk', () => {
    const r = buildRecommendations({
      riskCategory: 'low', aqiCategory: 'good', profile,
      symptoms: { ...noSymptoms, shortnessOfBreath: true, chestDiscomfort: true },
    });
    expect(r.seekCareNotice).toMatch(/healthcare professional/);
  });

  it('never uses diagnostic language', () => {
    for (const risk of ['low', 'moderate', 'high', 'very_high'] as const) {
      const text = JSON.stringify(buildRecommendations({ riskCategory: risk, aqiCategory: 'severe', profile, symptoms: noSymptoms }));
      expect(text).not.toMatch(/\b(diagnos(is|ed) (of|with)|you have|detect(s|ed)? (a )?disease)\b/i);
    }
  });
});
