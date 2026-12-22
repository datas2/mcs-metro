import type { CityPreset, PoiCategory, Station } from '../../shared/types';
import { haversineDistanceKm } from './geo';
import type { Language } from './i18n';

export const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;
export const WEEKDAYS_SHORT_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const WEEKDAYS_FULL = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
] as const;
export const WEEKDAYS_FULL_EN = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const MONTHS_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

export const MONTHS_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function getMonthShort(monthIndex: number, lang: Language = 'pt'): string {
  return (lang === 'en' ? MONTHS_SHORT_EN : MONTHS_SHORT)[monthIndex] ?? 'Jan';
}

export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export const MINUTES_PER_DAY = 24 * 60;
export const DAYS_PER_YEAR = 365;
export const MINUTES_PER_YEAR = DAYS_PER_YEAR * MINUTES_PER_DAY;
export const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

// Day 0 of our reference calendar = Jan 1 (Thursday -> dayIndex 3)
// Start at March 2 (dayOfYear = 31 + 28 + 1 = 60), Monday 07:30
export const INITIAL_YEAR_MINUTES = 60 * MINUTES_PER_DAY + 7 * 60 + 30;

export interface ParsedClock {
  dayOfYear: number; // 0..364
  monthIndex: number; // 0..11
  monthShort: string;
  dayOfMonth: number; // 1..31
  formattedDate: string; // e.g. "02 Mar"
  dayIndex: number; // 0 = Seg ... 6 = Dom
  dayShort: string;
  dayFull: string;
  hour: number;
  minute: number;
  formattedTime: string;
  periodLabel: string;
  seasonLabel: string;
  holidayName: string | null;
}

export function getDayOfYearForMonthDay(monthIndex: number, dayOfMonth: number): number {
  let sum = 0;
  for (let m = 0; m < monthIndex; m++) sum += MONTH_DAYS[m];
  const clampedDay = Math.max(1, Math.min(MONTH_DAYS[monthIndex], dayOfMonth));
  return sum + (clampedDay - 1);
}

export function getSimMinutesPerRealSecond(simSpeed: number): number {
  // 1x: fluid pace (~3 sim-min/s -> ~15 sim-min in 5s, matching A->B trips)
  // 2x: brisk pace (15 sim-min/s)
  // 4x: fast-forward (144 sim-min/s -> 1 month in 5 real minutes)
  if (simSpeed <= 0) return 0;
  if (simSpeed >= 4) return 43200 / 300; // 144 sim-min/s -> 5 min/month
  if (simSpeed >= 2) return 15; // 15 sim-min/s
  return 3; // 3 sim-min/s (fluid real-time feel)
}

export function getCalendarHoliday(
  monthIndex: number,
  dayOfMonth: number,
  cityId?: string,
  lang: Language = 'pt'
): string | null {
  const key = `${monthIndex + 1}-${dayOfMonth}`;
  const NATIONAL_PT: Record<string, string> = {
    '1-1': 'Confraternização Universal',
    '2-15': 'Carnaval',
    '2-16': 'Carnaval',
    '4-21': 'Tiradentes',
    '5-1': 'Dia do Trabalho',
    '6-4': 'Corpus Christi',
    '9-7': 'Independência do Brasil',
    '10-12': 'N. Sra. Aparecida',
    '11-2': 'Finados',
    '11-15': 'Proclamação da República',
    '11-20': 'Consciência Negra',
    '12-25': 'Natal',
  };
  const NATIONAL_EN: Record<string, string> = {
    '1-1': "New Year's Day",
    '2-15': 'Carnival',
    '2-16': 'Carnival',
    '4-21': 'Tiradentes Day',
    '5-1': 'Labor Day',
    '6-4': 'Corpus Christi',
    '9-7': 'Independence Day',
    '10-12': 'Our Lady of Aparecida',
    '11-2': "All Souls' Day",
    '11-15': 'Republic Proclamation',
    '11-20': 'Black Consciousness Day',
    '12-25': 'Christmas Day',
  };
  const national = lang === 'en' ? NATIONAL_EN[key] : NATIONAL_PT[key];
  if (national) return national;

  // Local municipal holidays
  if (cityId === 'sao-paulo' && key === '1-25') {
    return lang === 'en' ? 'São Paulo Anniversary' : 'Aniversário de São Paulo';
  }
  if (cityId === 'campinas' && key === '7-14') {
    return lang === 'en' ? 'Campinas Anniversary' : 'Aniversário de Campinas';
  }
  if (cityId === 'curitiba' && key === '3-29') {
    return lang === 'en' ? 'Curitiba Anniversary' : 'Aniversário de Curitiba';
  }
  if (cityId === 'rio-de-janeiro' && key === '1-20') {
    return lang === 'en' ? 'St. Sebastian Day (Rio)' : 'São Sebastião (RJ)';
  }
  return null;
}

export function getModeSeasonalFactor(
  mode: string,
  monthIndex: number,
  isHoliday: boolean
): number {
  let factor = 1.0;
  const isVacationMonth = monthIndex === 0 || monthIndex === 6 || monthIndex === 11;
  if (isVacationMonth) {
    if (mode === 'intercity') factor = 1.24;
    else if (mode === 'ferry') factor = 1.28;
    else if (mode === 'cable_car') factor = 1.3;
    else if (mode === 'bus' || mode === 'brt' || mode === 'trolleybus') factor = 0.88;
  } else if (monthIndex >= 2 && monthIndex <= 5) {
    if (mode === 'metro' || mode === 'vlt' || mode === 'bus' || mode === 'brt') {
      factor = 1.06;
    }
  }

  if (isHoliday) {
    if (mode === 'ferry' || mode === 'cable_car') factor *= 1.32;
    else if (mode === 'intercity') factor *= 1.18;
    else factor *= 0.72;
  }

  return factor;
}

export function parseYearMinutes(
  yearMinutes: number,
  cityId?: string,
  lang: Language = 'pt'
): ParsedClock {
  const normalized =
    ((Math.floor(yearMinutes) % MINUTES_PER_YEAR) + MINUTES_PER_YEAR) %
    MINUTES_PER_YEAR;
  const dayOfYear = Math.floor(normalized / MINUTES_PER_DAY);
  const dayMin = normalized % MINUTES_PER_DAY;
  const hour = Math.floor(dayMin / 60);
  const minute = dayMin % 60;

  let remaining = dayOfYear;
  let monthIndex = 0;
  while (monthIndex < 11 && remaining >= MONTH_DAYS[monthIndex]) {
    remaining -= MONTH_DAYS[monthIndex];
    monthIndex += 1;
  }
  const dayOfMonth = remaining + 1;
  const monthShort = getMonthShort(monthIndex, lang);
  const formattedDate = `${String(dayOfMonth).padStart(2, '0')} ${monthShort}`;

  // Offset +3 so dayOfYear 60 (02 Mar) is Monday (dayIndex 0)
  const dayIndex = (dayOfYear + 3) % 7;
  const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const holidayName = getCalendarHoliday(monthIndex, dayOfMonth, cityId, lang);

  return {
    dayOfYear,
    monthIndex,
    monthShort,
    dayOfMonth,
    formattedDate,
    dayIndex,
    dayShort: (lang === 'en' ? WEEKDAYS_SHORT_EN : WEEKDAYS_SHORT)[dayIndex],
    dayFull: (lang === 'en' ? WEEKDAYS_FULL_EN : WEEKDAYS_FULL)[dayIndex],
    hour,
    minute,
    formattedTime,
    periodLabel: holidayName
      ? `${lang === 'en' ? 'Holiday' : 'Feriado'}: ${holidayName}`
      : getPeriodLabel(dayIndex, hour, lang),
    seasonLabel: getSeasonLabel(monthIndex, lang),
    holidayName,
  };
}

export function getSeasonLabel(monthIndex: number, lang: Language = 'pt'): string {
  if (monthIndex === 0 || monthIndex === 6) {
    return lang === 'en' ? 'School Holidays' : 'Férias Escolares';
  }
  if (monthIndex === 11) {
    return lang === 'en' ? 'Year-End Shopping' : 'Compras de Fim de Ano';
  }
  if (monthIndex === 1) {
    return lang === 'en' ? 'Back to School / Carnival' : 'Retorno / Carnaval';
  }
  return lang === 'en' ? 'Regular Season' : 'Período Regular';
}

export function getMonthSeasonalFactor(monthIndex: number): number {
  // Jan & Jul school holidays slightly lower commuter peak; Dec retail raises overall volume
  if (monthIndex === 0) return 0.86;
  if (monthIndex === 6) return 0.89;
  if (monthIndex === 11) return 1.14;
  if (monthIndex === 1) return 0.94;
  return 1.0;
}

export function getPoiSeasonalFactor(category: PoiCategory, monthIndex: number): number {
  if (category === 'school') {
    if (monthIndex === 0 || monthIndex === 6) return 0.35; // School holidays
    return 1.05;
  }
  if (category === 'mall' || category === 'shop') {
    if (monthIndex === 11) return 1.38; // Natal / Dezembro
    if (monthIndex === 0) return 0.92;
    return 1.0;
  }
  if (category === 'park' || category === 'recreation') {
    if (monthIndex === 0 || monthIndex === 6 || monthIndex === 11) return 1.25;
    return 1.0;
  }
  if (category === 'airport') {
    if (monthIndex === 0 || monthIndex === 6 || monthIndex === 11) return 1.28;
    return 1.0;
  }
  return 1.0;
}

export function getPeriodLabel(
  dayIndex: number,
  hour: number,
  lang: Language = 'pt'
): string {
  if (hour >= 0 && hour < 5) return lang === 'en' ? 'Late Night' : 'Madrugada';
  if (dayIndex === 6) {
    return hour >= 10 && hour <= 18
      ? lang === 'en'
        ? 'Sunday (Leisure)'
        : 'Domingo (Lazer)'
      : lang === 'en'
        ? 'Sunday'
        : 'Domingo';
  }
  if (dayIndex === 5) {
    return hour >= 10 && hour <= 17
      ? lang === 'en'
        ? 'Saturday (Retail)'
        : 'Sábado (Comércio)'
      : lang === 'en'
        ? 'Saturday'
        : 'Sábado';
  }
  if (hour >= 7 && hour <= 9) return lang === 'en' ? 'Morning Peak' : 'Pico da Manhã';
  if (hour >= 12 && hour <= 14) return lang === 'en' ? 'Lunch Hour' : 'Almoço';
  if (hour >= 17 && hour <= 19) return lang === 'en' ? 'Evening Peak' : 'Pico da Tarde';
  if (hour >= 20) return lang === 'en' ? 'Night' : 'Noturno';
  return lang === 'en' ? 'Business Hours' : 'Horário Comercial';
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
 * Returns a demand multiplier for a given day (0..6), hour (0..23), and month (0..11),
 * weighted by the nearest urban pole category.
 */
export function getTimeDemandMultiplier(
  dayIndex: number,
  hour: number,
  city: CityPreset,
  station?: Station,
  monthIndex = 2
): number {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const d = ((Math.floor(dayIndex) % 7) + 7) % 7;

  const baseCurve =
    d === 6 ? SUNDAY_CURVE[h] : d === 5 ? SATURDAY_CURVE[h] : WEEKDAY_CURVE[h];
  const monthFactor = getMonthSeasonalFactor(monthIndex);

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
        const vac = monthIndex === 0 || monthIndex === 6 ? 0.55 : 1.0;
        poleFactor = (isWeekend ? 0.52 : h >= 7 && h <= 21 ? 1.18 : 0.75) * vac;
      } else if (nearestPole.category === 'centro') {
        poleFactor = isWeekend ? 0.72 : h >= 8 && h <= 18 ? 1.15 : 0.85;
      } else if (nearestPole.category === 'aeroporto') {
        const holiday = monthIndex === 0 || monthIndex === 6 || monthIndex === 11 ? 1.25 : 1.0;
        poleFactor = (h >= 5 && h <= 23 ? 1.05 : 0.65) * holiday;
      } else if (nearestPole.category === 'polo') {
        const dec = monthIndex === 11 ? 1.2 : 1.0;
        poleFactor = (isWeekend && h >= 10 && h <= 20 ? 1.25 : 1.0) * dec;
      }
    }
  }

  return Number((baseCurve * monthFactor * poleFactor).toFixed(3));
}

export function compute24hDemandProfile(
  dayIndex: number,
  city: CityPreset,
  stations: Station[],
  monthIndex = 2
): Array<{ hour: number; label: string; factor: number }> {
  const result: Array<{ hour: number; label: string; factor: number }> = [];
  for (let h = 0; h < 24; h++) {
    let sum = 0;
    if (stations.length === 0) {
      sum = getTimeDemandMultiplier(dayIndex, h, city, undefined, monthIndex);
    } else {
      for (const st of stations) {
        sum += getTimeDemandMultiplier(dayIndex, h, city, st, monthIndex);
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
  stations: Station[],
  monthIndex = 2,
  lang: Language = 'pt'
): Array<{ dayIndex: number; dayShort: string; relativePct: number }> {
  const monthFactor = getMonthSeasonalFactor(monthIndex);
  const days = lang === 'en' ? WEEKDAYS_SHORT_EN : WEEKDAYS_SHORT;
  return days.map((dayShort, idx) => {
    const base = DAY_VOLUME_FACTOR[idx] * monthFactor;
    let poleBias = 1.0;
    if (stations.length > 0 && city.poles.length > 0) {
      const avg =
        stations.reduce(
          (acc, st) => acc + getTimeDemandMultiplier(idx, 12, city, st, monthIndex),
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
