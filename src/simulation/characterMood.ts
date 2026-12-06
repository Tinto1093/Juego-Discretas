import { INITIAL_BUDGET, INITIAL_REPUTATION } from './constants';
import type { GameState } from './state';

export type CharacterMoodId = 'normal' | 'tired' | 'rich' | 'poor' | 'sad' | 'happy';

export interface CharacterMoodState {
  primaryMood: CharacterMoodId;
  activeTraits: CharacterMoodId[];
  headline: string;
  flavorNote: string;
  isTired: boolean;
  isRich: boolean;
  isPoor: boolean;
  isSad: boolean;
  isHappy: boolean;
  fatigueScore: number;
}

const MOOD_HEADLINES: Record<CharacterMoodId, string> = {
  normal: 'Normal',
  tired: 'Más cansado',
  rich: 'Más rico',
  poor: 'Más pobre',
  sad: 'Más triste',
  happy: 'Más feliz',
};

export const RUSH_DURATION_CYCLES = 4;
export const MONEY_RUSH_STEP = 250;
export const FAME_RUSH_STEP = 0.6;

/**
 * Actualiza el subidón temporal por dinero o fama (adaptación hedónica estilo HTSDOF).
 * Con el paso de los ciclos el subidón decae y el jugador vuelve a su estado base
 * hasta alcanzar un nuevo pico más alto.
 */
export function updateCharacterMoodRush(state: GameState, decay: boolean): void {
  const tracker = state.moodTracker;

  if (decay) {
    if (tracker.moneyRushCycles > 0) tracker.moneyRushCycles -= 1;
    if (tracker.fameRushCycles > 0) tracker.fameRushCycles -= 1;
    if (tracker.moneyRushCycles === 0 && tracker.fameRushCycles === 0) {
      tracker.lastRushSource = null;
    }
  }

  if (state.budget >= tracker.peakBudgetBaseline + MONEY_RUSH_STEP) {
    tracker.peakBudgetBaseline = state.budget;
    tracker.moneyRushCycles = RUSH_DURATION_CYCLES;
    tracker.lastRushSource = 'money';
  }

  if (state.reputation >= tracker.peakReputationBaseline + FAME_RUSH_STEP) {
    tracker.peakReputationBaseline = Math.round(state.reputation * 10) / 10;
    tracker.fameRushCycles = RUSH_DURATION_CYCLES;
    tracker.lastRushSource = 'fame';
  }
}

export function computeCharacterMood(state: GameState): CharacterMoodState {
  const tracker = state.moodTracker;
  const fatigueScore =
    state.cycleCount +
    state.town.manualDispatches * 2 +
    Math.floor(state.town.suspicion / 25);

  const isTired = fatigueScore >= 6;
  const isPoor = state.budget < 120;
  const isRich = state.budget >= 1200;
  const isSad = state.reputation < 1.8 || state.town.suspicion >= 75;

  const hasMoneyJump = state.budget >= tracker.peakBudgetBaseline + MONEY_RUSH_STEP;
  const hasFameJump = state.reputation >= tracker.peakReputationBaseline + FAME_RUSH_STEP;
  const isHappy =
    !isSad &&
    (tracker.moneyRushCycles > 0 ||
      tracker.fameRushCycles > 0 ||
      hasMoneyJump ||
      hasFameJump);

  const activeTraits: CharacterMoodId[] = [];
  if (isSad) activeTraits.push('sad');
  if (isPoor) activeTraits.push('poor');
  if (isRich) activeTraits.push('rich');
  if (isHappy) activeTraits.push('happy');
  if (isTired) activeTraits.push('tired');
  if (activeTraits.length === 0) activeTraits.push('normal');

  const primaryMood: CharacterMoodId = activeTraits[0];

  let flavorNote = 'Empezando desde cero en el pueblo.';
  if (isSad) {
    flavorNote = 'La presión y las malas reseñas te pasan factura.';
  } else if (isHappy) {
    flavorNote =
      tracker.lastRushSource === 'fame' || hasFameJump
        ? 'Subidón de fama: se te pasará cuando te acostumbres.'
        : 'Subidón por el dinero: la euforia dura poco.';
  } else if (
    tracker.peakBudgetBaseline > INITIAL_BUDGET ||
    tracker.peakReputationBaseline > INITIAL_REPUTATION
  ) {
    flavorNote = 'Ya te acostumbraste al nivel actual. Necesitas más para sentir lo mismo.';
  }

  return {
    primaryMood,
    activeTraits,
    headline: MOOD_HEADLINES[primaryMood],
    flavorNote,
    isTired,
    isRich,
    isPoor,
    isSad,
    isHappy,
    fatigueScore,
  };
}
