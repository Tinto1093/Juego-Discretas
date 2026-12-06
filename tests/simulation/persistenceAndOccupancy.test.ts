import { afterEach, describe, expect, it, vi } from 'vitest';
import { POLLITO_NODE_ID, TOWN_NODE_ID } from '../../src/simulation/constants';
import {
  canPlaceNode,
  deleteNode,
  discoverPollitoFarm,
  evaluateNetwork,
  getNodeById,
  placeEdge,
  placeNode,
  resetGameState,
  unlockWebUpgrade,
} from '../../src/simulation/engine';
import { enterNodeEnvironment } from '../../src/simulation/interiors';
import {
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
  clearSavedGameState,
  loadGameState,
  saveGameState,
} from '../../src/simulation/persistence';
import { createInitialGameState } from '../../src/simulation/state';

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('Persistencia en Storage y limpieza al reiniciar (Fase 1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('guarda y carga una partida completa reconstruyendo map y analysis vía onHydrate', () => {
    const storage = createMockStorage();
    const state = createInitialGameState();
    state.budget = 2500;
    state.reputation = 3.75;
    state.viewMode = 'network';
    state.paused = true;
    state.altHeld = true;
    state.carlitosPcOpen = true;
    state.town.manualDispatches = 3;
    state.town.suspicion = 28;

    discoverPollitoFarm(state);
    expect(placeNode(state, 'dryer', 21, 14).ok).toBe(true);
    expect(placeNode(state, 'packer', 28, 17).ok).toBe(true);
    const [dryer, packer] = state.nodes.slice(-2);
    expect(placeEdge(state, POLLITO_NODE_ID, dryer.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, dryer.id, packer.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, packer.id, TOWN_NODE_ID, 'trail').ok).toBe(true);
    expect(unlockWebUpgrade(state, 'app_catalog').ok).toBe(true);

    const saved = saveGameState(state, storage);
    expect(saved).toBe(true);
    const raw = storage.getItem(SAVE_STORAGE_KEY);
    expect(raw).not.toBeNull();

    const parsed = JSON.parse(raw!);
    expect(parsed.version).toBe(SAVE_VERSION);
    expect(parsed.state.map).toBeUndefined();
    expect(parsed.state.analysis).toBeUndefined();

    const loaded = loadGameState((hydrated) => {
      hydrated.analysis = evaluateNetwork(hydrated);
    }, storage);

    expect(loaded).not.toBeNull();
    expect(loaded!.budget).toBe(state.budget);
    expect(loaded!.reputation).toBe(3.75);
    expect(loaded!.viewMode).toBe('network');
    expect(loaded!.nodes).toHaveLength(state.nodes.length);
    expect(loaded!.edges).toHaveLength(state.edges.length);
    expect(loaded!.unlockedWebNodes).toEqual(['app_catalog']);
    expect(loaded!.town.manualDispatches).toBe(3);
    expect(loaded!.town.suspicion).toBe(28);
    expect(loaded!.map.cells.length).toBeGreaterThan(0);
    expect(loaded!.analysis.connected).toBe(true);
    expect(loaded!.analysis.maxFlow).toBeGreaterThan(0);

    // Flags transitorios se limpian al guardar/cargar
    expect(loaded!.paused).toBe(false);
    expect(loaded!.altHeld).toBe(false);
    expect(loaded!.carlitosPcOpen).toBe(false);
  });

  it('devuelve null ante ausencia, JSON corrupto o versión incompatible', () => {
    const storage = createMockStorage();

    expect(loadGameState(undefined, storage)).toBeNull();

    storage.setItem(SAVE_STORAGE_KEY, '{json-corrupto');
    expect(loadGameState(undefined, storage)).toBeNull();

    const state = createInitialGameState();
    saveGameState(state, storage);
    const envelope = JSON.parse(storage.getItem(SAVE_STORAGE_KEY)!);
    envelope.version = SAVE_VERSION + 99;
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(envelope));

    expect(loadGameState(undefined, storage)).toBeNull();
  });

  it('clearSavedGameState y resetGameState eliminan la partida guardada', () => {
    const storage = createMockStorage();
    vi.stubGlobal('localStorage', storage);

    const state = createInitialGameState();
    state.budget = 999;
    state.settings.typewriterEnabled = false;
    expect(saveGameState(state)).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    clearSavedGameState(storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    expect(saveGameState(state)).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    resetGameState(state);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(state.budget).toBe(createInitialGameState().budget);
    expect(state.settings.typewriterEnabled).toBe(false);
  });
});

describe('Ocupación de Pollito y borrado seguro de nodos (Fase 1)', () => {
  it('canPlaceNode explica terreno reservado cuando Finca de Pollito aún no está descubierta', () => {
    const state = createInitialGameState();
    const pollito = getNodeById(state, POLLITO_NODE_ID)!;
    expect(pollito.discovered).toBe(false);
    expect(pollito.col).toBe(7);
    expect(pollito.row).toBe(19);

    const beforeDiscover = canPlaceNode(state, 'dryer', pollito.col, pollito.row);
    expect(beforeDiscover.ok).toBe(false);
    expect(beforeDiscover.reason).toBe('Terreno reservado para una finca aún no descubierta.');

    discoverPollitoFarm(state);
    const afterDiscover = canPlaceNode(state, 'dryer', pollito.col, pollito.row);
    expect(afterDiscover.ok).toBe(false);
    expect(afterDiscover.reason).toBe('Esa celda ya tiene una instalación.');
  });

  it('deleteNode rechaza nodos fijos con mensaje claro y limpia currentNodeId/interior en nodos borrables', () => {
    const state = createInitialGameState();
    state.budget = 2000;

    // Fijos no se borran
    expect(deleteNode(state, TOWN_NODE_ID)).toBe(false);
    expect(state.statusMessage).toContain('instalación fija');
    expect(getNodeById(state, TOWN_NODE_ID)).toBeDefined();

    expect(deleteNode(state, POLLITO_NODE_ID)).toBe(false);
    expect(state.statusMessage).toContain('instalación fija');
    expect(getNodeById(state, POLLITO_NODE_ID)).toBeDefined();

    // Nodo no fijo estando dentro de su interior
    expect(placeNode(state, 'dryer', 15, 10).ok).toBe(true);
    const dryer = state.nodes[state.nodes.length - 1];
    state.viewMode = 'network';
    expect(enterNodeEnvironment(state, dryer.id)).toBe(true);
    expect(state.viewMode).toBe('interior');
    expect(state.currentNodeId).toBe(dryer.id);
    expect(state.interior?.nodeId).toBe(dryer.id);

    expect(deleteNode(state, dryer.id)).toBe(true);
    expect(getNodeById(state, dryer.id)).toBeUndefined();
    expect(state.selectedNodeId).toBeNull();
    expect(state.currentNodeId).toBe(TOWN_NODE_ID);
    expect(state.interior).toBeNull();
    expect(state.viewMode).toBe('network');
  });
});
