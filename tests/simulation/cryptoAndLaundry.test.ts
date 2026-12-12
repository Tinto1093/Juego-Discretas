import { describe, expect, it } from 'vitest';
import {
  CRYPTO_DAG_GATEWAY_NODE_ID,
  CRYPTO_REVENUE_SHARE,
  LAUNDRY_BASE_CAPACITY,
  LAUNDRY_BASE_FEE,
  LAUNDRY_CAPACITY_STEP,
  LAUNDRY_FEE_STEP,
  MIN_LAUNDRY_FEE,
  POLLITO_NODE_ID,
  TOWN_NODE_ID,
} from '../../src/simulation/constants';
import {
  advanceSimulation,
  discoverPollitoFarm,
  evaluateNetwork,
  getActiveLaundryNodes,
  getNodeAtCell,
  getNodeLaundryCapacity,
  getNodeLaundryFee,
  isValidStageLink,
  placeEdge,
  placeNode,
  unlockWebUpgrade,
  upgradeNodeInInterior,
} from '../../src/simulation/engine';
import { enterNodeEnvironment, getInteriorRoomDef } from '../../src/simulation/interiors';
import { loadGameState, saveGameState } from '../../src/simulation/persistence';
import { createInitialGameState } from '../../src/simulation/state';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

function buildBasicConnectedNetwork(budget = 2500) {
  const state = createInitialGameState();
  state.budget = budget;
  discoverPollitoFarm(state);

  expect(placeNode(state, 'dryer', 15, 19).ok).toBe(true);
  expect(placeNode(state, 'packer', 23, 19).ok).toBe(true);

  const dryerId = getNodeAtCell(state, 15, 19)!.id;
  const packerId = getNodeAtCell(state, 23, 19)!.id;

  expect(placeEdge(state, POLLITO_NODE_ID, dryerId, 'trail').ok).toBe(true);
  expect(placeEdge(state, dryerId, packerId, 'trail').ok).toBe(true);
  expect(placeEdge(state, packerId, TOWN_NODE_ID, 'trail').ok).toBe(true);

  state.analysis = evaluateNetwork(state);
  expect(state.analysis.connected).toBe(true);
  return { state, dryerId, packerId };
}

describe('Lavado de Cripto, Fachadas y Bono Kruskal', () => {
  it('restringe correctamente las etapas hacia y desde Fachada (laundry)', () => {
    expect(isValidStageLink('market', 'laundry').ok).toBe(true);
    expect(isValidStageLink('laundry', 'laundry').ok).toBe(true);
    expect(isValidStageLink('market', 'dryer').ok).toBe(false);
    expect(isValidStageLink('packer', 'laundry').ok).toBe(false);
    expect(isValidStageLink('laundry', 'market').ok).toBe(false);
  });

  it('activar ml_wallets habilita pagos 70% en cripto caliente (₿) que se lavan via Fachadas conectadas desde (t)', () => {
    const { state } = buildBasicConnectedNetwork(2500);

    expect(state.cryptoEnabled).toBe(false);
    expect(unlockWebUpgrade(state, CRYPTO_DAG_GATEWAY_NODE_ID).ok).toBe(true);
    expect(state.cryptoEnabled).toBe(true);
    expect(state.news.some((n) => n.id === 'crypto_gateway')).toBe(true);

    const budgetBeforeFirstCycle = state.budget;
    state.cycleProgress = state.cycleDuration;
    expect(advanceSimulation(state, 0.016)).toBe(true);

    const report1 = state.lastCycleReport!;
    const expectedCrypto1 = Math.round(report1.revenue * CRYPTO_REVENUE_SHARE);
    const expectedCash1 = report1.revenue - expectedCrypto1;
    expect(report1.cryptoEarned).toBe(expectedCrypto1);
    expect(report1.cashEarned).toBe(expectedCash1);
    expect(report1.launderedCrypto).toBe(0);
    expect(state.hotCrypto).toBe(expectedCrypto1);
    expect(state.budget).toBe(budgetBeforeFirstCycle + expectedCash1);

    // Construimos y conectamos una Fachada desde Pueblo Capicúa (t)
    expect(placeNode(state, 'laundry', 34, 19).ok).toBe(true);
    const laundryNode = getNodeAtCell(state, 34, 19)!;
    expect(placeEdge(state, TOWN_NODE_ID, laundryNode.id, 'trail').ok).toBe(true);

    const activeFronts = getActiveLaundryNodes(state);
    expect(activeFronts.map((n) => n.id)).toEqual([laundryNode.id]);
    expect(getNodeLaundryCapacity(laundryNode)).toBe(LAUNDRY_BASE_CAPACITY);
    expect(getNodeLaundryFee(laundryNode)).toBe(LAUNDRY_BASE_FEE);

    const budgetBeforeSecondCycle = state.budget;
    const hotBeforeSecond = state.hotCrypto;
    state.cycleProgress = state.cycleDuration;
    expect(advanceSimulation(state, 0.016)).toBe(true);

    const report2 = state.lastCycleReport!;
    const earnedCrypto2 = report2.cryptoEarned!;
    const availableToLaunder = hotBeforeSecond + earnedCrypto2;
    const expectedLaundered = Math.min(availableToLaunder, LAUNDRY_BASE_CAPACITY);
    const expectedCleanAdded = Math.round(expectedLaundered * (1 - LAUNDRY_BASE_FEE));

    expect(report2.launderedCrypto).toBe(expectedLaundered);
    expect(report2.launderedCashAdded).toBe(expectedCleanAdded);
    expect(state.hotCrypto).toBe(availableToLaunder - expectedLaundered);
    expect(state.budget).toBe(budgetBeforeSecondCycle + report2.cashEarned! + expectedCleanAdded);
    expect(state.news.some((n) => n.id === 'first_laundry')).toBe(true);
  });

  it('permite mejoras interiores de comisión y capacidad en Fachada y pago mixto ₿/$ en ramas cripto/opsec', () => {
    const state = createInitialGameState();
    state.budget = 1000;
    expect(placeNode(state, 'laundry', 33, 20).ok).toBe(true);
    const laundry = getNodeAtCell(state, 33, 20)!;

    expect(upgradeNodeInInterior(state, laundry.id, 'quality').ok).toBe(true);
    expect(getNodeLaundryFee(laundry)).toBe(Number((LAUNDRY_BASE_FEE - LAUNDRY_FEE_STEP).toFixed(2)));
    for (let i = 0; i < 2; i++) {
      expect(upgradeNodeInInterior(state, laundry.id, 'quality').ok).toBe(true);
    }
    expect(getNodeLaundryFee(laundry)).toBeGreaterThanOrEqual(MIN_LAUNDRY_FEE);

    expect(upgradeNodeInInterior(state, laundry.id, 'capacity').ok).toBe(true);
    expect(getNodeLaundryCapacity(laundry)).toBe(LAUNDRY_BASE_CAPACITY + LAUNDRY_CAPACITY_STEP);

    // Interior 10x7 válido para Fachada
    expect(enterNodeEnvironment(state, laundry.id)).toBe(true);
    const room = getInteriorRoomDef('laundry', state);
    expect(room.cols).toBe(10);
    expect(room.rows).toBe(7);

    // Pago mixto (usa hotCrypto primero en cripto_lavado/opsec_anon, pero no en dark_clearnet)
    state.budget = 25;
    state.hotCrypto = 40;
    expect(unlockWebUpgrade(state, 'app_catalog').ok).toBe(false);
    expect(unlockWebUpgrade(state, CRYPTO_DAG_GATEWAY_NODE_ID).ok).toBe(true); // cuesta 50: 40₿ + $10
    expect(state.hotCrypto).toBe(0);
    expect(state.budget).toBe(15);
  });

  it('activa el bono Kruskal +10% en margen/u a partir del Hito 2 con eficiencia ≥ 75%', () => {
    const { state } = buildBasicConnectedNetwork(2500);
    expect(state.analysis.infraEfficiencyPct).not.toBeNull();
    expect(state.analysis.infraEfficiencyPct!).toBeGreaterThanOrEqual(75);
    expect(state.milestoneIndex).toBe(0);
    expect(state.analysis.kruskalBonusActive).toBe(false);

    const marginWithoutBonus = state.analysis.marginPerUnit;
    state.milestoneIndex = 1;
    const withBonus = evaluateNetwork(state);
    expect(withBonus.kruskalBonusActive).toBe(true);
    expect(withBonus.marginPerUnit).toBe(Math.round(marginWithoutBonus * 1.1 * 10) / 10);
  });

  it('persiste y restaura nodos Fachada, hotCrypto y cryptoEnabled en LocalStorage', () => {
    const storage = createMemoryStorage();
    const state = createInitialGameState();
    state.budget = 800;
    state.cryptoEnabled = true;
    state.hotCrypto = 42;
    state.unlockedWebNodes.push(CRYPTO_DAG_GATEWAY_NODE_ID);
    expect(placeNode(state, 'laundry', 34, 19).ok).toBe(true);
    const laundry = getNodeAtCell(state, 34, 19)!;
    expect(enterNodeEnvironment(state, laundry.id)).toBe(true);

    expect(saveGameState(state, storage)).toBe(true);
    const loaded = loadGameState(undefined, storage);
    expect(loaded).not.toBeNull();
    expect(loaded!.cryptoEnabled).toBe(true);
    expect(loaded!.hotCrypto).toBe(42);
    expect(loaded!.nodes.some((n) => n.id === laundry.id && n.kind === 'laundry')).toBe(true);
    expect(loaded!.interior?.kind).toBe('laundry');
  });
});
