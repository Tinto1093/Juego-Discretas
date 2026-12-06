import { POLLITO_NODE_ID } from './constants';
import { getNodeById, isRestaurantUnlocked } from './engine';
import type { GameState } from './state';

export type MissionStepId =
  | 'talk_carlitos'
  | 'visit_pollito'
  | 'register_carlitos'
  | 'dispatch_mailbox'
  | 'connect_network'
  | 'grow_empire'
  | 'restaurant_ready';

export interface MissionInfo {
  id: MissionStepId;
  step: number;
  totalSteps: number;
  title: string;
  description: string;
  completed: boolean;
}

export function getActiveMission(state: GameState): MissionInfo {
  const pollitoDiscovered = Boolean(getNodeById(state, POLLITO_NODE_ID)?.discovered);
  const { rawMushrooms, registeredOrders, manualDispatches, restaurantInaugurated } = state.town;

  if (!pollitoDiscovered) {
    return {
      id: 'talk_carlitos',
      step: 1,
      totalSteps: 6,
      title: 'Paso 1/6 · Habla con Carlitos',
      description: 'Ve con Carlitos y pulsa [E] para revelar la Finca de Pollito.',
      completed: false,
    };
  }

  if (
    rawMushrooms === 0 &&
    registeredOrders === 0 &&
    manualDispatches === 0 &&
    !state.analysis.connected
  ) {
    return {
      id: 'visit_pollito',
      step: 2,
      totalSteps: 6,
      title: 'Paso 2/6 · Cosecha en Pollito',
      description: 'Abre el Mapa [M], entra a Finca de Pollito y recoge hongos.',
      completed: false,
    };
  }

  if (rawMushrooms > 0 && !state.analysis.connected) {
    return {
      id: 'register_carlitos',
      step: 3,
      totalSteps: 6,
      title: 'Paso 3/6 · Sube el lote',
      description: 'Habla con Carlitos [E] para registrar los hongos en la web.',
      completed: false,
    };
  }

  if (registeredOrders > 0 && !state.analysis.connected) {
    return {
      id: 'dispatch_mailbox',
      step: 4,
      totalSteps: 6,
      title: 'Paso 4/6 · Envía por buzón',
      description: 'Acércate a un buzón del pueblo y pulsa [E] para despachar.',
      completed: false,
    };
  }

  if (!state.analysis.connected) {
    return {
      id: 'connect_network',
      step: 5,
      totalSteps: 6,
      title: 'Paso 5/6 · Conecta la red',
      description: 'En el Mapa [M], une Proveedor → Secadero → Empaque → Pueblo Capicúa.',
      completed: false,
    };
  }

  if (!isRestaurantUnlocked(state)) {
    return {
      id: 'grow_empire',
      step: 6,
      totalSteps: 6,
      title: 'Paso 6/6 · Sube a 4.0★',
      description: `Alcanza 4.0★ de reputación (${state.reputation.toFixed(1)}★/4.0★) mejorando nodos y el árbol [F].`,
      completed: false,
    };
  }

  return {
    id: 'restaurant_ready',
    step: 6,
    totalSteps: 6,
    title: 'Objetivo Final · Restaurante',
    description: restaurantInaugurated
      ? '¡Restaurante Gourmet inaugurado! Sigue optimizando tu red.'
      : 'Ve al Restaurante Gourmet al sur del pueblo y pulsa [E].',
    completed: Boolean(restaurantInaugurated),
  };
}
