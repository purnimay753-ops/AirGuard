import { describe, expect, it } from 'vitest';
import { demoProvider } from '../src/services/providers/demoProvider';

const delhi = { id: 3, name: 'Delhi', latitude: 28.6139, longitude: 77.209, timezone: 'Asia/Kolkata' };
const bengaluru = { id: 5, name: 'Bengaluru', latitude: 12.9716, longitude: 77.5946, timezone: 'Asia/Kolkata' };

const day = (iso: string) => {
  const from = new Date(iso);
  return demoProvider.getReadings(delhi, from, new Date(from.getTime() + 86_400_000 - 1));
};
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe('demo simulator', () => {
  it('is deterministic: same location and time give identical values', async () => {
    const a = await day('2026-12-01T00:00:00Z');
    const b = await day('2026-12-01T00:00:00Z');
    expect(a).toEqual(b);
    expect(a).toHaveLength(144); // one reading every 10 minutes
  });

  it('changes smoothly between consecutive readings', async () => {
    const readings = await day('2026-12-01T00:00:00Z');
    for (let i = 1; i < readings.length; i++) {
      const prev = readings[i - 1].pm25!;
      expect(Math.abs(readings[i].pm25! - prev) / prev).toBeLessThan(0.15);
    }
  });

  it('produces physically plausible ranges', async () => {
    for (const r of await day('2026-06-15T00:00:00Z')) {
      expect(r.pm10!).toBeGreaterThanOrEqual(r.pm25!);
      expect(r.humidityPct!).toBeGreaterThanOrEqual(12);
      expect(r.humidityPct!).toBeLessThanOrEqual(98);
      expect(r.windSpeedMs!).toBeGreaterThan(0);
    }
  });

  it('makes Delhi winter much more polluted than Delhi monsoon', async () => {
    const winter = mean((await day('2026-01-10T00:00:00Z')).map((r) => r.pm25!));
    const monsoon = mean((await day('2026-07-20T00:00:00Z')).map((r) => r.pm25!));
    expect(winter).toBeGreaterThan(monsoon * 2);
  });

  it('gives different cities different characteristics', async () => {
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date(from.getTime() + 86_400_000);
    const d = mean((await demoProvider.getReadings(delhi, from, to)).map((r) => r.pm25!));
    const b = mean((await demoProvider.getReadings(bengaluru, from, to)).map((r) => r.pm25!));
    expect(d).toBeGreaterThan(b * 2);
  });
});
