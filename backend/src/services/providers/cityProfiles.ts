/**
 * Parameters for the DEMO simulator only.
 *
 * These are hand-chosen *simulation settings* that give each city a plausible
 * character (e.g. Delhi has much worse winter particulate pollution than
 * Bengaluru, coastal cities are more humid and windy, high-altitude cities
 * have lower surface pressure). They are NOT measured statistics and must not
 * be cited as data.
 */
export interface CityProfile {
  pm25Base: number;        // typical PM2.5 level, µg/m³
  pm25SeasonAmp: number;   // 0..1, winter high / monsoon low swing
  pm10Ratio: number;       // PM10 ≈ PM2.5 × ratio
  no2Base: number;         // µg/m³
  so2Base: number;         // µg/m³
  o3Base: number;          // µg/m³ (afternoon peak level)
  tempMean: number;        // °C annual mean
  tempSeasonAmp: number;   // °C half-range between hottest (May) and coldest (Jan)
  tempDiurnalAmp: number;  // °C half-range day vs night
  humidityMean: number;    // %
  windMean: number;        // m/s
  pressureMean: number;    // hPa (surface pressure depends on altitude)
}

const PROFILES: Record<string, CityProfile> = {
  delhi:     { pm25Base: 95, pm25SeasonAmp: 0.65, pm10Ratio: 2.0, no2Base: 45, so2Base: 12, o3Base: 45, tempMean: 25, tempSeasonAmp: 9, tempDiurnalAmp: 6, humidityMean: 58, windMean: 2.2, pressureMean: 990 },
  lucknow:   { pm25Base: 85, pm25SeasonAmp: 0.6, pm10Ratio: 1.8, no2Base: 35, so2Base: 10, o3Base: 40, tempMean: 26, tempSeasonAmp: 8, tempDiurnalAmp: 6, humidityMean: 64, windMean: 2.0, pressureMean: 995 },
  kolkata:   { pm25Base: 60, pm25SeasonAmp: 0.55, pm10Ratio: 1.7, no2Base: 40, so2Base: 12, o3Base: 38, tempMean: 27, tempSeasonAmp: 4.5, tempDiurnalAmp: 4.5, humidityMean: 74, windMean: 2.4, pressureMean: 1008 },
  bhopal:    { pm25Base: 45, pm25SeasonAmp: 0.45, pm10Ratio: 1.8, no2Base: 25, so2Base: 10, o3Base: 42, tempMean: 25, tempSeasonAmp: 6.5, tempDiurnalAmp: 6, humidityMean: 55, windMean: 2.6, pressureMean: 958 },
  indore:    { pm25Base: 42, pm25SeasonAmp: 0.45, pm10Ratio: 1.9, no2Base: 25, so2Base: 10, o3Base: 42, tempMean: 25, tempSeasonAmp: 6, tempDiurnalAmp: 6, humidityMean: 55, windMean: 2.8, pressureMean: 946 },
  mumbai:    { pm25Base: 38, pm25SeasonAmp: 0.4, pm10Ratio: 1.9, no2Base: 35, so2Base: 12, o3Base: 36, tempMean: 28, tempSeasonAmp: 2, tempDiurnalAmp: 3, humidityMean: 74, windMean: 3.5, pressureMean: 1009 },
  pune:      { pm25Base: 36, pm25SeasonAmp: 0.4, pm10Ratio: 1.8, no2Base: 30, so2Base: 10, o3Base: 40, tempMean: 25, tempSeasonAmp: 4, tempDiurnalAmp: 7, humidityMean: 60, windMean: 2.8, pressureMean: 946 },
  hyderabad: { pm25Base: 38, pm25SeasonAmp: 0.35, pm10Ratio: 1.9, no2Base: 30, so2Base: 10, o3Base: 40, tempMean: 27, tempSeasonAmp: 4, tempDiurnalAmp: 6, humidityMean: 60, windMean: 3.0, pressureMean: 950 },
  chennai:   { pm25Base: 30, pm25SeasonAmp: 0.25, pm10Ratio: 1.8, no2Base: 25, so2Base: 10, o3Base: 35, tempMean: 29, tempSeasonAmp: 3, tempDiurnalAmp: 4, humidityMean: 74, windMean: 3.8, pressureMean: 1008 },
  bengaluru: { pm25Base: 30, pm25SeasonAmp: 0.25, pm10Ratio: 1.8, no2Base: 28, so2Base: 8, o3Base: 35, tempMean: 24, tempSeasonAmp: 2.5, tempDiurnalAmp: 6, humidityMean: 64, windMean: 3.0, pressureMean: 912 },
};

/**
 * Generic profile for any other searched location: pollution rises towards the
 * Indo-Gangetic plain (higher latitude in India). Rough heuristic for demo only.
 */
function genericProfile(latitude: number): CityProfile {
  const north = Math.max(0, Math.min(1, (latitude - 10) / 20));
  return {
    pm25Base: 28 + 55 * north,
    pm25SeasonAmp: 0.25 + 0.35 * north,
    pm10Ratio: 1.85,
    no2Base: 25 + 10 * north,
    so2Base: 10,
    o3Base: 38,
    tempMean: 28 - 4 * north,
    tempSeasonAmp: 2.5 + 6 * north,
    tempDiurnalAmp: 5.5,
    humidityMean: 65 - 8 * north,
    windMean: 2.8,
    pressureMean: 1000,
  };
}

export function getCityProfile(name: string, latitude: number): CityProfile {
  return PROFILES[name.trim().toLowerCase()] ?? genericProfile(latitude);
}
