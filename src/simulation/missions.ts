import { POLLITO_NODE_ID } from './constants';
import { getNodeById, isRestaurantUnlocked } from './engine';
import type { GameState } from './state';

export type MissionStepId =
  | 'talk_carlitos'
  | 'visit_pollito'
  | 'register_carlitos'
  | 'dispatch_mailbox'
  | 'build_first_network'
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
  const hasDryer = state.nodes.some((n) => n.kind === 'dryer' && n.discovered);
  const hasPacker = state.nodes.some((n) => n.kind === 'packer' && n.discovered);
  const totalSteps = 7;

  if (!pollitoDiscovered) {
    return {
      id: 'talk_carlitos',
      step: 1,
      totalSteps,
      title: 'Paso 1/7 · Habla con Carlitos',
      description: 'Ve con Carlitos y pulsa [E] para revelar la Finca de Polla Joven.',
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
      totalSteps,
      title: 'Paso 2/7 · Cosecha en Polla Joven',
      description: 'Abre el Mapa [M], entra a Finca de Polla Joven y recoge hongos.',
      completed: false,
    };
  }

  if (rawMushrooms > 0 && !state.analysis.connected) {
    return {
      id: 'register_carlitos',
      step: 3,
      totalSteps,
      title: 'Paso 3/7 · Sube el lote',
      description: 'Habla con Carlitos [E] para registrar los hongos en la web.',
      completed: false,
    };
  }

  if (registeredOrders > 0 && !state.analysis.connected) {
    return {
      id: 'dispatch_mailbox',
      step: 4,
      totalSteps,
      title: 'Paso 4/7 · Envía por buzón',
      description: 'Acércate a un buzón del pueblo y pulsa [E] para despachar.',
      completed: false,
    };
  }

  if (!state.analysis.connected && (!hasDryer || !hasPacker)) {
    return {
      id: 'build_first_network',
      step: 5,
      totalSteps,
      title: 'Paso 5/7 · Instala Secadero y Empaque',
      description:
        'Pulsa [M] para abrir el mapa y coloca un Secadero (SEC) y un Empaque (EMP) en el valle.',
      completed: false,
    };
  }

  if (!state.analysis.connected) {
    return {
      id: 'connect_network',
      step: 6,
      totalSteps,
      title: 'Paso 6/7 · Conecta la red',
      description:
        'En el Mapa [M], conecta Finca de Polla Joven → Secadero → Empaque → Pueblo Capicúa.',
      completed: false,
    };
  }

  if (!isRestaurantUnlocked(state)) {
    return {
      id: 'grow_empire',
      step: 7,
      totalSteps,
      title: 'Paso 7/7 · Sube a 4.0★',
      description: `Alcanza 4.0★ de reputación (${state.reputation.toFixed(1)}★/4.0★) mejorando nodos y el árbol [F].`,
      completed: false,
    };
  }

  return {
    id: 'restaurant_ready',
    step: 7,
    totalSteps,
    title: 'Objetivo Final · Restaurante',
    description: restaurantInaugurated
      ? '¡Restaurante Gourmet inaugurado! Sigue optimizando tu red.'
      : 'Ve al Restaurante Gourmet al sur del pueblo y pulsa [E].',
    completed: Boolean(restaurantInaugurated),
  };
}
