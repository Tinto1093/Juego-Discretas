import type { GameState } from './state';

export type CharacterMoodId = 'normal' | 'tired' | 'rich' | 'poor' | 'sad' | 'happy';

export interface CharacterMoodState {
  primaryMood: CharacterMoodId;
  activeTraits: CharacterMoodId[];
  headline: string;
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

export function computeCharacterMood(state: GameState): CharacterMoodState {
  const fatigueScore =
    state.cycleCount +
    state.town.manualDispatches * 2 +
    Math.floor(state.town.suspicion / 25);

  const isTired = fatigueScore >= 6;
  const isPoor = state.budget < 120;
  const isRich = state.budget >= 1200;
  const isSad = state.reputation < 1.8 || state.town.suspicion >= 75;
  const isHappy = !isSad && (state.reputation >= 3.5 || state.milestoneCompleted);

  const activeTraits: CharacterMoodId[] = [];
  if (isSad) activeTraits.push('sad');
  if (isPoor) activeTraits.push('poor');
  if (isHappy) activeTraits.push('happy');
  if (isRich) activeTraits.push('rich');
  if (isTired) activeTraits.push('tired');
  if (activeTraits.length === 0) activeTraits.push('normal');

  const primaryMood: CharacterMoodId = activeTraits[0];

  return {
    primaryMood,
    activeTraits,
    headline: MOOD_HEADLINES[primaryMood],
    isTired,
    isRich,
    isPoor,
    isSad,
    isHappy,
    fatigueScore,
  };
}
