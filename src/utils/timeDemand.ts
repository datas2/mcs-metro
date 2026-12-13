import type { CityPreset, Station } from '../../shared/types';
import { haversineDistanceKm } from './geo';

export const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;
export const WEEKDAYS_FULL = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
] as const;

export const MINUTES_PER_DAY = 24 * 60;
export const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

// Default start: Monday 07:30 (morning commute building up)
export const INITIAL_WEEK_MINUTES = 0 * MINUTES_PER_DAY + 7 * 60 + 30;

export interface ParsedClock {
  dayIndex: number; // 0 = Seg ... 6 = Dom
  dayShort: string;
  dayFull: string;
  hour: number;
  minute: number;
  formattedTime: string;
  periodLabel: string;
}

export function parseWeekMinutes(weekMinutes: number): ParsedClock {
  const normalized =
    ((Math.floor(weekMinutes) % MINUTES_PER_WEEK) + MINUTES_PER_WEEK) %
    MINUTES_PER_WEEK;
  const dayIndex = Math.floor(normalized / MINUTES_PER_DAY);
  const dayMin = normalized % MINUTES_PER_DAY;
  const hour = Math.floor(dayMin / 60);
  const minute = dayMin % 60;
  const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  return {
    dayIndex,
    dayShort: WEEKDAYS_SHORT[dayIndex],
    dayFull: WEEKDAYS_FULL[dayIndex],
    hour,
    minute,
    formattedTime,
    periodLabel: getPeriodLabel(dayIndex, hour),
  };
}

export function getPeriodLabel(dayIndex: number, hour: number): string {
  if (hour >= 0 && hour < 5) return 'Madrugada';
  if (dayIndex === 6) return hour >= 10 && hour <= 18 ? 'Domingo (Lazer)' : 'Domingo';
  if (dayIndex === 5) return hour >= 10 && hour <= 17 ? 'Sábado (Comércio)' : 'Sábado';
  if (hour >= 7 && hour <= 9) return 'Pico da Manhã';
  if (hour >= 12 && hour <= 14) return 'Almoço';
  if (hour >= 17 && hour <= 19) return 'Pico da Tarde';
  if (hour >= 20) return 'Noturno';
  return 'Horário Comercial';
}

// Hourly baseline curves (0..23h)
const WEEKDAY_CURVE = [
  0.12, 0.08, 0.06, 0.07, 0.16, 0.42, 0.78, 1.32, 1.45, 1.15, 0.85, 0.82,
  0.94, 0.90, 0.82, 0.86, 1.05, 1.42, 1.48, 1.18, 0.82, 0.58, 0.36, 0.20,
];

const SATURDAY_CURVE = [
  0.14, 0.09, 0.07, 0.06, 0.10, 0.22, 0.40, 0.62, 0.80, 0.96, 1.08, 1.12,
  1.10, 1.02, 0.96, 0.94, 0.88, 0.82, 0.74, 0.62, 0.48, 0.38, 0.28, 0.18,
];

const SUNDAY_CURVE = [
  0.12, 0.08, 0.06, 0.05, 0.07, 0.14, 0.24, 0.34, 0.46, 0.58, 0.68, 0.74,
  0.76, 0.72, 0.68, 0.66, 0.64, 0.60, 0.54, 0.44, 0.34, 0.26, 0.18, 0.14,
];

const DAY_VOLUME_FACTOR = [1.0, 1.02, 1.04, 1.03, 1.08, 0.74, 0.48];

/**
 * Returns a demand multiplier for a given day (0..6) and hour (0..23),
 * optionally weighted by the nearest urban pole category (e.g. university vs leisure vs airport).
 */
export function getTimeDemandMultiplier(
  dayIndex: number,
  hour: number,
  city: CityPreset,
  station?: Station
): number {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const d = ((Math.floor(dayIndex) % 7) + 7) % 7;

  const baseCurve =
    d === 6 ? SUNDAY_CURVE[h] : d === 5 ? SATURDAY_CURVE[h] : WEEKDAY_CURVE[h];

  let poleFactor = 1.0;
  if (station && city.poles.length > 0) {
    let nearestPole = city.poles[0];
    let minDist = Infinity;
    for (const p of city.poles) {
      const dist = haversineDistanceKm(station, p);
      if (dist < minDist) {
        minDist = dist;
        nearestPole = p;
      }
    }

    if (minDist <= 4.5) {
      const isWeekend = d >= 5;
      if (nearestPole.category === 'universidade') {
        poleFactor = isWeekend ? 0.52 : h >= 7 && h <= 21 ? 1.18 : 0.75;
      } else if (nearestPole.category === 'centro') {
        poleFactor = isWeekend ? 0.72 : h >= 8 && h <= 18 ? 1.15 : 0.85;
      } else if (nearestPole.category === 'aeroporto') {
        poleFactor = h >= 5 && h <= 23 ? 1.05 : 0.65;
      } else if (nearestPole.category === 'polo') {
        poleFactor = isWeekend && h >= 10 && h <= 20 ? 1.25 : 1.0;
      }
    }
  }

  return Number((baseCurve * poleFactor).toFixed(3));
}

export function compute24hDemandProfile(
  dayIndex: number,
  city: CityPreset,
  stations: Station[]
): Array<{ hour: number; label: string; factor: number }> {
  const result: Array<{ hour: number; label: string; factor: number }> = [];
  for (let h = 0; h < 24; h++) {
    let sum = 0;
    if (stations.length === 0) {
      sum = getTimeDemandMultiplier(dayIndex, h, city);
    } else {
      for (const st of stations) {
        sum += getTimeDemandMultiplier(dayIndex, h, city, st);
      }
      sum /= stations.length;
    }
    result.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}h`,
      factor: Number(sum.toFixed(2)),
    });
  }
  return result;
}

export function computeWeeklyDemandProfile(
  city: CityPreset,
  stations: Station[]
): Array<{ dayIndex: number; dayShort: string; relativePct: number }> {
  return WEEKDAYS_SHORT.map((dayShort, idx) => {
    const base = DAY_VOLUME_FACTOR[idx];
    let poleBias = 1.0;
    if (stations.length > 0 && city.poles.length > 0) {
      const avg =
        stations.reduce(
          (acc, st) => acc + getTimeDemandMultiplier(idx, 12, city, st),
          0
        ) / stations.length;
      poleBias = 0.85 + avg * 0.2;
    }
    return {
      dayIndex: idx,
      dayShort,
      relativePct: Math.min(100, Math.round(base * poleBias * 92)),
    };
  });
}
