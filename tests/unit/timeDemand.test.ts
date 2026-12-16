import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCalendarHoliday,
  getModeSeasonalFactor,
  getSimMinutesPerRealSecond,
  parseYearMinutes,
} from '../../src/utils/timeDemand';

describe('Time Engine, Holidays & Mode Seasonality', () => {
  it('advances 1 month in 10m (1x), 7m (2x), and 5m (4x)', () => {
    const minutesPerMonth = 43200;
    assert.equal(Math.round(minutesPerMonth / getSimMinutesPerRealSecond(1)), 600);
    assert.equal(Math.round(minutesPerMonth / getSimMinutesPerRealSecond(2)), 420);
    assert.equal(Math.round(minutesPerMonth / getSimMinutesPerRealSecond(4)), 300);
    assert.equal(getSimMinutesPerRealSecond(0), 0);
  });

  it('detects national and local municipal holidays', () => {
    assert.equal(getCalendarHoliday(0, 1, 'campinas'), 'Confraternização Universal');
    assert.equal(getCalendarHoliday(6, 14, 'campinas'), 'Aniversário de Campinas');
    assert.equal(getCalendarHoliday(0, 25, 'sao-paulo'), 'Aniversário de São Paulo');
    assert.equal(getCalendarHoliday(2, 29, 'curitiba'), 'Aniversário de Curitiba');
    assert.equal(getCalendarHoliday(2, 29, 'campinas'), null);
  });

  it('adjusts demand per mode across vacation months and holidays', () => {
    const decIntercity = getModeSeasonalFactor('intercity', 11, false);
    const decBus = getModeSeasonalFactor('bus', 11, false);
    assert.ok(decIntercity > 1.2);
    assert.ok(decBus < 0.95);

    const holidayFerry = getModeSeasonalFactor('ferry', 4, true);
    const holidayMetro = getModeSeasonalFactor('metro', 4, true);
    assert.ok(holidayFerry > 1.2);
    assert.ok(holidayMetro < 0.8);
  });

  it('formats holiday period label in parsed clock', () => {
    // Jan 25 (dayOfYear = 24) in Sao Paulo
    const clock = parseYearMinutes(24 * 1440 + 10 * 60, 'sao-paulo');
    assert.equal(clock.holidayName, 'Aniversário de São Paulo');
    assert.ok(clock.periodLabel.includes('Feriado'));
  });
});
