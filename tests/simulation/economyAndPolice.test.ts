import { describe, expect, it } from 'vitest';
import {
  AUTO_MARKET_BASE_DRAIN,
  POLLITO_NODE_ID,
  TOWN_NODE_ID,
} from '../../src/simulation/constants';
import {
  advanceSimulation,
  collectFromPollito,
  discoverPollitoFarm,
  getNodeById,
  placeEdge,
  placeNode,
  registerHouseVisit,
  sellOrPackFromHouse,
  syncPoliceRoster,
  unlockLogisticsUpgrade,
  unlockWebUpgrade,
  upgradeEdge,
} from '../../src/simulation/engine';
import {
  enterInterior,
  exitInterior,
  interactInInterior,
} from '../../src/simulation/interiors';
import { createInitialGameState, type GameState } from '../../src/simulation/state';
import {
  TOWN_NPCS,
  applyDialogueOption,
  getNearbyTownInteraction,
  interactInTown,
  updateTownPolice,
} from '../../src/simulation/town';

function buildMultiBiomeChain(state: GameState): {
  dryerId: string;
  packerId: string;
} {
  state.budget = 8000;
  discoverPollitoFarm(state);
  expect(placeNode(state, 'dryer', 21, 14).ok).toBe(true);
  expect(placeNode(state, 'packer', 28, 17).ok).toBe(true);

  const [dryer, packer] = state.nodes.slice(-2);
  expect(placeEdge(state, POLLITO_NODE_ID, dryer.id, 'trail').ok).toBe(true);
  expect(placeEdge(state, dryer.id, packer.id, 'trail').ok).toBe(true);
  expect(placeEdge(state, packer.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

  return { dryerId: dryer.id, packerId: packer.id };
}

describe('Fase 3: Peajes, liquidez de mercado y economía de casa', () => {
  it('asigna biomeCrossings/toll en placeEdge y upgradeEdge, cobra tollsPaid solo en rutas activas y 0 en drones', () => {
    const state = createInitialGameState();
    const { dryerId, packerId } = buildMultiBiomeChain(state);

    // La arista desde Pollito (bosque) hasta dryer (pradera) cruza biomas y tiene peaje > 0
    const srcEdge = state.edges.find((e) => e.from === POLLITO_NODE_ID)!;
    expect(srcEdge.biomeCrossings).toBeGreaterThan(0);
    expect(srcEdge.toll).toBeGreaterThan(0);

    // Añadir una arista paralela saturada (flujo 0) para verificar que no cobra peaje inactivo
    expect(placeEdge(state, POLLITO_NODE_ID, dryerId, 'trail').ok).toBe(true);
    const idleEdge = state.edges[state.edges.length - 1];
    expect(state.analysis.edgeFlows.get(idleEdge.id)).toBe(0);
    expect(idleEdge.toll).toBeGreaterThan(0);

    const activeTollsExpected = state.edges
      .filter((e) => (state.analysis.edgeFlows.get(e.id) ?? 0) > 0)
      .reduce((sum, e) => sum + e.toll, 0);
    expect(activeTollsExpected).toBeGreaterThan(0);

    const deliveredExpected = Math.min(20, Math.floor(state.analysis.maxFlow));
    const grossExpected = Math.round(deliveredExpected * state.analysis.marginPerUnit);
    const budgetBefore = state.budget;

    expect(advanceSimulation(state, state.cycleDuration)).toBe(true);
    expect(state.lastCycleReport?.tollsPaid).toBe(activeTollsExpected);
    expect(state.lastCycleReport?.revenue).toBe(grossExpected - activeTollsExpected);
    expect(state.budget).toBe(budgetBefore + grossExpected - activeTollsExpected);

    // Mejorar todas las aristas a drone anula todos los peajes
    expect(unlockLogisticsUpgrade(state, 'log_ruteo')).toBe(true);
    expect(unlockLogisticsUpgrade(state, 'log_carreteras')).toBe(true);
    expect(unlockLogisticsUpgrade(state, 'flota_carga')).toBe(true);
    expect(unlockLogisticsUpgrade(state, 'flota_empaque')).toBe(true);
    expect(unlockLogisticsUpgrade(state, 'log_drones')).toBe(true);
    expect(unlockLogisticsUpgrade(state, 'log_drones_ruta')).toBe(true);

    for (const edge of state.edges) {
      expect(upgradeEdge(state, edge.id, 'drone')).toBe(true);
      expect(edge.toll).toBe(0);
    }

    const budgetBeforeDroneCycle = state.budget;
    const deliveredDrone = Math.min(20, Math.floor(state.analysis.maxFlow));
    const grossDrone = Math.round(deliveredDrone * state.analysis.marginPerUnit);
    expect(advanceSimulation(state, state.cycleDuration)).toBe(true);
    expect(state.lastCycleReport?.tollsPaid).toBe(0);
    expect(state.lastCycleReport?.revenue).toBe(grossDrone);
    expect(state.budget).toBe(budgetBeforeDroneCycle + grossDrone);
    expect(packerId).toBeTruthy();
  });

  it('drena registeredOrders automáticamente en advanceSimulation sin estancarse', () => {
    const state = createInitialGameState();
    state.reputation = 3.2; // Math.floor(3.2) = 3 (> AUTO_MARKET_BASE_DRAIN=2)
    state.town.registeredOrders = 5;
    state.town.registeredQuality = 80;
    const budgetBefore = state.budget;

    expect(advanceSimulation(state, state.cycleDuration)).toBe(true);
    expect(state.lastCycleReport?.autoSoldOrders).toBe(3);
    expect(state.town.registeredOrders).toBe(2);
    expect(state.budget).toBeGreaterThan(budgetBefore);

    // Segundo ciclo termina de drenar los 2 restantes (alcanza AUTO_MARKET_BASE_DRAIN)
    expect(advanceSimulation(state, state.cycleDuration)).toBe(true);
    expect(state.lastCycleReport?.autoSoldOrders).toBe(AUTO_MARKET_BASE_DRAIN);
    expect(state.town.registeredOrders).toBe(0);
    expect(state.town.registeredQuality).toBe(0);
  });

  it('sellOrPackFromHouse y el escritorio de Tu Casa permiten empacar o vender con impacto en calor y sospecha', () => {
    const state = createInitialGameState();
    expect(sellOrPackFromHouse(state, 'pack_publish')).toBe(false);
    expect(sellOrPackFromHouse(state, 'direct_sale')).toBe(false);

    // Empacar desde casa mueve rawMushrooms -> registeredOrders y suma calor leve
    collectFromPollito(state);
    expect(sellOrPackFromHouse(state, 'pack_publish')).toBe(true);
    expect(state.town.rawMushrooms).toBe(0);
    expect(state.town.registeredOrders).toBe(4);
    expect(state.town.houseHeat).toBe(6);

    // Escritorio de Tu Casa: antes de hablar con Carlitos pide visitarlo; tras descubrir abre Mi App
    collectFromPollito(state);
    enterInterior(state, 'player_house');
    state.interior!.playerX = 3.5;
    state.interior!.playerY = 3.2;
    expect(interactInInterior(state).handled).toBe(true);
    expect(state.activeDialogue?.speaker).toBe('Tu Escritorio');
    applyDialogueOption(state, 'close');

    // Venta directa desde casa usando la función operativa
    const budgetBefore = state.budget;
    expect(sellOrPackFromHouse(state, 'direct_sale')).toBe(true);
    expect(state.budget).toBeGreaterThan(budgetBefore);
    expect(state.town.rawMushrooms).toBe(0);
    expect(state.town.registeredOrders).toBe(0);
    expect(state.town.houseHeat).toBe(28);
    expect(state.town.suspicion).toBe(12);
    exitInterior(state);

    // Con la app desbloqueada (tras hablar con Carlitos), el escritorio abre la consola operativa
    discoverPollitoFarm(state);
    enterInterior(state, 'player_house');
    state.interior!.playerX = 3.5;
    state.interior!.playerY = 3.2;
    expect(interactInInterior(state).openPlayerApp).toBe(true);
    expect(state.playerAppOpen).toBe(true);
  });
});

describe('Fase 3: Tráfico en casa, sospecha por volumen y policía dinámica', () => {
  it('registerHouseVisit acumula houseHeat, empuja sospecha desde 35% y decae 4/ciclo', () => {
    const state = createInitialGameState();
    collectFromPollito(state);

    // Entrar repetidamente por la puerta de Tu Casa en el pueblo dentro de <= 3 ciclos
    state.town.playerX = 7.5;
    state.town.playerY = 8.5;
    expect(interactInTown(state).enteredInterior).toBe('player_house');
    expect(state.town.houseVisitStreak).toBe(1);
    expect(state.town.houseHeat).toBe(12);
    exitInterior(state);

    registerHouseVisit(state); // streak 2: +12 cargo + 8 = 32
    expect(state.town.houseVisitStreak).toBe(2);
    expect(state.town.houseHeat).toBe(32);

    registerHouseVisit(state); // streak 3: +12 cargo + 16 = 60 >= 35 -> sube sospecha
    expect(state.town.houseHeat).toBe(60);
    expect(state.town.suspicion).toBeGreaterThan(0);

    // Enfriamiento de houseHeat (-4 por ciclo) y reinicio de racha tras > 3 ciclos
    for (let i = 0; i < 4; i++) {
      advanceSimulation(state, state.cycleDuration);
    }
    expect(state.town.houseHeat).toBe(44);
    state.town.rawMushrooms = 0;
    registerHouseVisit(state);
    expect(state.town.houseVisitStreak).toBe(1);
  });

  it('mantiene sospecha viva con rutas activas y permite mitigarla con OpSec', () => {
    const state = createInitialGameState();
    const { dryerId, packerId } = buildMultiBiomeChain(state);
    // Aumentar flujo para un volumen alto (~22+ uds)
    expect(placeEdge(state, POLLITO_NODE_ID, dryerId, 'trail').ok).toBe(true);
    expect(placeEdge(state, dryerId, packerId, 'trail').ok).toBe(true);
    expect(placeEdge(state, packerId, TOWN_NODE_ID, 'trail').ok).toBe(true);

    for (let i = 0; i < 6; i++) {
      advanceSimulation(state, state.cycleDuration);
    }
    expect(state.town.suspicion).toBeGreaterThan(0);
    const highSuspWithoutOpSec = state.town.suspicion;

    // Desbloquear nodos OpSec reduce significativamente la ganancia neta de sospecha
    state.budget = 5000;
    expect(unlockWebUpgrade(state, 'sec_alias').ok).toBe(true);
    expect(unlockWebUpgrade(state, 'sec_pgp').ok).toBe(true);
    expect(unlockWebUpgrade(state, 'sec_tor').ok).toBe(true);
    expect(unlockWebUpgrade(state, 'app_catalog').ok).toBe(true);
    expect(unlockWebUpgrade(state, 'sec_escrow').ok).toBe(true);
    expect(unlockWebUpgrade(state, 'sec_abogados').ok).toBe(true);

    for (let i = 0; i < 6; i++) {
      advanceSimulation(state, state.cycleDuration);
    }
    expect(state.town.suspicion).toBeLessThan(highSuspWithoutOpSec);
  });

  it('escala oficiales con syncPoliceRoster (1 -> 4) preservando posiciones, patrulla y alerta con throttle', () => {
    const state = createInitialGameState();
    expect(TOWN_NPCS.some((n) => n.id === 'police')).toBe(false);
    expect(state.town.officers).toHaveLength(1);

    // Mover al oficial 0 ligeramente antes de escalar para validar preservación de posición
    updateTownPolice(state, 0.5);
    const savedX = state.town.officers[0].x;
    const savedY = state.town.officers[0].y;
    expect(savedX !== 21.5 || savedY !== 14.5).toBe(true);

    state.town.suspicion = 35;
    syncPoliceRoster(state);
    expect(state.town.officers).toHaveLength(2);
    expect(state.town.officers[0].x).toBe(savedX);
    expect(state.town.officers[0].y).toBe(savedY);

    state.town.suspicion = 60;
    syncPoliceRoster(state);
    expect(state.town.officers).toHaveLength(3);

    state.milestoneIndex = 2;
    syncPoliceRoster(state);
    expect(state.town.officers).toHaveLength(4);

    // Interacción [E] cerca del oficial dinámico abre diálogo de policía
    const officer0 = state.town.officers[0];
    state.town.playerX = officer0.x + 0.5;
    state.town.playerY = officer0.y;
    const nearby = getNearbyTownInteraction(state);
    expect(nearby?.kind).toBe('npc');
    expect(nearby?.npcId).toBe('police');

    // Investigación cuando houseHeat >= 50
    state.town.suspicion = 10;
    state.town.houseHeat = 55;
    state.town.playerX = 30.5;
    state.town.playerY = 28.5; // lejos de oficiales
    updateTownPolice(state, 0.1);
    expect(state.town.officers[0].alertState).toBe('investigate');

    // Alerta + throttle cuando ve al jugador con hongos en rango de visión
    state.town.houseHeat = 0;
    state.town.suspicion = 10;
    state.town.rawMushrooms = 4;
    officer0.x = 20.5;
    officer0.y = 16.5;
    officer0.facing = 'right';
    state.town.playerX = 22.0;
    state.town.playerY = 16.5;

    // 10 frames cortos (~0.16s) activan 'alert' sin disparar subida instantánea por frame
    for (let i = 0; i < 10; i++) {
      updateTownPolice(state, 0.016);
    }
    expect(officer0.alertState).toBe('alert');
    expect(state.town.suspicion).toBe(10);

    // Al completar >= 1s acumulado de exposición sube sospecha suavemente
    updateTownPolice(state, 0.9);
    expect(state.town.suspicion).toBeGreaterThan(10);
    expect(state.town.suspicion).toBeLessThanOrEqual(15);
    expect(getNodeById(state, POLLITO_NODE_ID)).toBeDefined();
  });
});
