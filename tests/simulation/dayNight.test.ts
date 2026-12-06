// Reloj del día (10 min reales), noche y dormir.
import { describe, expect, it } from 'vitest';
import {
  CYCLES_PER_DAY,
  formatClock,
  getDayNumber,
  getHourOfDay,
  getNightDarkness,
  isNightHour,
} from '../../src/simulation/constants';
import { sleepUntilMorning } from '../../src/simulation/engine';
import { createInitialGameState } from '../../src/simulation/state';

describe('Día y noche', () => {
  it('el día empieza a las 6:00, dura 240 ciclos (10 min) y oscurece de noche', () => {
    expect(CYCLES_PER_DAY * 2.5).toBe(600);
    expect(getHourOfDay(0)).toBe(6);
    expect(getHourOfDay(CYCLES_PER_DAY / 2)).toBe(18);
    expect(formatClock(getHourOfDay(CYCLES_PER_DAY / 4))).toBe('12:00');
    expect(getNightDarkness(12)).toBe(0);
    expect(getNightDarkness(23)).toBeGreaterThan(0.5);
    expect(isNightHour(21)).toBe(true);
    expect(isNightHour(10)).toBe(false);
  });

  it('solo se duerme de noche y se despierta a las 6:00 del día siguiente', () => {
    const state = createInitialGameState();
    expect(sleepUntilMorning(state)).toBe(false);
    expect(state.cycleCount).toBe(0);

    state.cycleCount = Math.round(CYCLES_PER_DAY * (15 / 24)); // 21:00
    expect(sleepUntilMorning(state)).toBe(true);
    expect(state.cycleCount).toBe(CYCLES_PER_DAY);
    expect(getDayNumber(state.cycleCount)).toBe(2);
    expect(getHourOfDay(state.cycleCount)).toBe(6);
  });
});
