import {
  CRYPTO_DAG_GATEWAY_NODE_ID,
  POLLITO_NODE_ID,
  TOWN_NODE_ID,
} from './constants';
import {
  advanceSimulation,
  discoverPollitoFarm,
  evaluateNetwork,
  getNodeAtCell,
  getNodeById,
  placeEdge,
  placeNode,
} from './engine';
import { LOGISTICS_DAG_NODES } from './logisticsTree';
import type { GameState } from './state';
import { WEB_DAG_NODES } from './webTree';

export function setupDebugGraphScenario(state: GameState): void {
  state.budget = Math.max(state.budget, 3000);
  discoverPollitoFarm(state);

  const revealFixedSource = (id: string): string => {
    const node = getNodeById(state, id);
    if (!node) {
      throw new Error(`Fixed zone producer not found: ${id}`);
    }
    node.discovered = true;
    return node.id;
  };

  const ensureNode = (kind: 'dryer' | 'packer', col: number, row: number): string => {
    const existing = getNodeAtCell(state, col, row);
    if (existing) return existing.id;
    placeNode(state, kind, col, row);
    return getNodeAtCell(state, col, row)!.id;
  };

  // Proveedores fijos en múltiples biomas: Finca de Pollito (7,19 Bosque/Caquita), Pantano (45,15 Brillosos), Montaña (19,4 Alpinos)
  // Secaderos en Desierto Norte (30,5) y Pradera (21,14); Empaques en Pradera (28,17) y (32,21) hacia Pueblo Capicúa (30,19)
  const srcSwampId = revealFixedSource('node_zone_swamp');
  const srcMountainId = revealFixedSource('node_zone_mountain');
  const dryDesertId = ensureNode('dryer', 30, 5);
  const dryMeadowId = ensureNode('dryer', 21, 14);
  const pckNorthId = ensureNode('packer', 28, 17);
  const pckSouthId = ensureNode('packer', 32, 21);

  const tryEdge = (from: string, to: string, kind: 'trail' | 'road' = 'trail'): void => {
    const already = state.edges.some((e) => e.from === from && e.to === to);
    if (!already) {
      placeEdge(state, from, to, kind);
    }
  };

  // Rutas paralelas y alternativas para probar Dijkstra, Edmonds-Karp, Corte Mínimo y Kruskal
  tryEdge(POLLITO_NODE_ID, dryMeadowId, 'trail');
  tryEdge(POLLITO_NODE_ID, dryDesertId, 'trail');
  tryEdge(srcSwampId, dryMeadowId, 'trail');
  tryEdge(srcSwampId, dryDesertId, 'road');
  tryEdge(srcMountainId, dryDesertId, 'trail');
  tryEdge(dryDesertId, pckNorthId, 'road');
  tryEdge(dryDesertId, pckSouthId, 'trail');
  tryEdge(dryMeadowId, pckNorthId, 'trail');
  tryEdge(dryMeadowId, pckSouthId, 'trail');
  tryEdge(pckNorthId, TOWN_NODE_ID, 'road');
  tryEdge(pckSouthId, TOWN_NODE_ID, 'trail');
  // Arista paralela hacia Pueblo Capicúa para demostrar capacidad y corte mínimo
  if (state.edges.filter((e) => e.from === pckNorthId && e.to === TOWN_NODE_ID).length < 2) {
    placeEdge(state, pckNorthId, TOWN_NODE_ID, 'trail');
  }

  state.cryptoEnabled = state.unlockedWebNodes.includes(CRYPTO_DAG_GATEWAY_NODE_ID);
  state.tutorialStep = 'completed';
  state.altLocked = true;
  state.analysis = evaluateNetwork(state);
  state.statusMessage =
    'Debug: Red multi-bioma montada hacia Pueblo Capicúa (Bosque, Pantano, Montaña, Desierto y Pradera).';
}

export function debugGrantBudget(state: GameState, amount = 5000): void {
  state.budget += amount;
  state.statusMessage = `Debug: +$${amount} añadidos (Total: $${state.budget}).`;
}

export function debugUnlockAllDag(state: GameState): void {
  discoverPollitoFarm(state);

  for (const node of WEB_DAG_NODES) {
    if (!state.unlockedWebNodes.includes(node.id)) {
      state.unlockedWebNodes.push(node.id);
    }
  }
  for (const node of LOGISTICS_DAG_NODES) {
    if (!state.unlockedLogisticsNodes.includes(node.id)) {
      state.unlockedLogisticsNodes.push(node.id);
    }
  }
  for (const node of state.nodes) {
    if (node.kind === 'source') {
      node.discovered = true;
    }
  }

  state.cryptoEnabled = state.unlockedWebNodes.includes(CRYPTO_DAG_GATEWAY_NODE_ID);
  state.tutorialStep = 'completed';
  state.analysis = evaluateNetwork(state);
  state.statusMessage = `Debug: Árboles completos desbloqueados (Web ${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length}, Logística ${state.unlockedLogisticsNodes.length}/${LOGISTICS_DAG_NODES.length}).`;
}

export function debugStepCycle(state: GameState): boolean {
  const wasPaused = state.paused;
  state.paused = false;
  state.cycleProgress = state.cycleDuration;
  const ran = advanceSimulation(state, 0.016);
  state.paused = wasPaused;
  if (ran && state.lastCycleReport) {
    state.statusMessage = `Debug Ciclo #${state.lastCycleReport.cycleNumber}: ${state.lastCycleReport.delivered}/${state.lastCycleReport.demand} uds · +$${state.lastCycleReport.revenue}.`;
  }
  return ran;
}

export function debugBoostReputation(state: GameState): void {
  state.reputation = 4.5;
  state.analysis = evaluateNetwork(state);
  state.statusMessage = 'Debug: Reputación fijada en 4.5★ (Restaurante Gourmet listo si hay red).';
}
