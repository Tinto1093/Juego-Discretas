import { describe, expect, it } from 'vitest';
import {
  EDGE_SPECS,
  POLLITO_NODE_ID,
  TOWN_NODE_ID,
} from '../../src/simulation/constants';
import {
  discoverPollitoFarm,
  evaluateNetwork,
  placeEdge,
  placeNode,
  unlockLogisticsUpgrade,
  upgradeEdge,
} from '../../src/simulation/engine';
import {
  extendOrthogonalPath,
  validateTilePath,
  type TileCoord,
} from '../../src/simulation/map';
import {
  SAVE_STORAGE_KEY,
  loadGameState,
  saveGameState,
} from '../../src/simulation/persistence';
import { createInitialGameState } from '../../src/simulation/state';

function createMemoryStorage(): Storage {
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

describe('Rutas discretas por cuadrícula de tiles y etapas estrictas', () => {
  it('calcula el peso exacto como la suma de cada tile trazado y impacta Dijkstra, costo y mejoras', () => {
    const state = createInitialGameState();
    state.budget = 5000;
    discoverPollitoFarm(state);

    // Zona controlada entre Secadero (15,15) y Empaque (18,15)
    // Fila 15 tiene pantanos en (16,15) y (17,15) [w=4 cada uno]
    // Fila 14 es toda pradera [w=1 cada uno]
    for (let c = 15; c <= 18; c++) {
      state.map.cells[14][c].terrain = 'meadow';
      state.map.cells[15][c].terrain = 'meadow';
    }
    state.map.cells[15][16].terrain = 'swamp';
    state.map.cells[15][17].terrain = 'swamp';

    expect(placeNode(state, 'dryer', 15, 15).ok).toBe(true);
    expect(placeNode(state, 'packer', 18, 15).ok).toBe(true);
    const [dryer, packer] = state.nodes.slice(-2);

    // 1. Ruta directa cruzando el pantano: (15,15)[1] + (16,15)[4] + (17,15)[4] + (18,15)[1] = 10
    const swampRoute: TileCoord[] = [
      { col: 15, row: 15 },
      { col: 16, row: 15 },
      { col: 17, row: 15 },
      { col: 18, row: 15 },
    ];
    expect(placeEdge(state, POLLITO_NODE_ID, dryer.id, 'trail').ok).toBe(true);
    const resSwamp = placeEdge(state, dryer.id, packer.id, 'trail', swampRoute);
    expect(resSwamp.ok).toBe(true);
    expect(resSwamp.weight).toBe(10);
    expect(resSwamp.cost).toBe(10 * EDGE_SPECS.trail.costPerWeight);
    expect(resSwamp.biomeCrossings).toBe(2);
    expect(placeEdge(state, packer.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

    const distThroughSwamp = state.analysis.shortestPathDistance;

    // 2. Ruta paralela rodeando por la pradera (fila 14): 6 casillas de pradera => suma = 6 < 10
    const meadowDetour: TileCoord[] = [
      { col: 15, row: 15 },
      { col: 15, row: 14 },
      { col: 16, row: 14 },
      { col: 17, row: 14 },
      { col: 18, row: 14 },
      { col: 18, row: 15 },
    ];
    const resDetour = placeEdge(state, dryer.id, packer.id, 'trail', meadowDetour);
    expect(resDetour.ok).toBe(true);
    expect(resDetour.weight).toBe(6);
    expect(resDetour.cost).toBe(6 * EDGE_SPECS.trail.costPerWeight);
    expect(resDetour.biomeCrossings).toBe(0);

    // Dijkstra elige el rodeo discreto de menor peso (ahorra 4 unidades de peso)
    expect(state.analysis.shortestPathDistance).toBeCloseTo(distThroughSwamp - 4, 6);

    // Mejorar la ruta de 6 casillas a Carretera conserva su path y recalcula peso a 6 * 0.5 = 3
    const detourEdge = state.edges[state.edges.length - 1];
    expect(detourEdge.path).toEqual(meadowDetour);
    expect(unlockLogisticsUpgrade(state, 'log_ruteo')).toBe(true);
    expect(unlockLogisticsUpgrade(state, 'log_carreteras')).toBe(true);
    expect(upgradeEdge(state, detourEdge.id, 'road')).toBe(true);
    expect(detourEdge.path).toEqual(meadowDetour);
    expect(detourEdge.weight).toBe(3);
  });

  it('extendOrthogonalPath avanza en pasos ortogonales, permite retroceder y evita auto-cruces', () => {
    const state = createInitialGameState();
    let path: TileCoord[] = [{ col: 10, row: 10 }];

    // Avance en L hasta (12, 12)
    path = extendOrthogonalPath(state.map, path, { col: 12, row: 12 });
    expect(validateTilePath(state.map, { col: 10, row: 10 }, { col: 12, row: 12 }, path).ok).toBe(
      true,
    );
    expect(path).toHaveLength(5);

    // Retroceder sobre una casilla ya trazada trunca limpiamente el camino
    const midCell = path[2];
    const rewound = extendOrthogonalPath(state.map, path, midCell);
    expect(rewound).toEqual(path.slice(0, 3));
  });

  it('persiste edge.path y sanea partidas antiguas sin path o con enlaces intra-etapa obsoletos', () => {
    const storage = createMemoryStorage();
    const state = createInitialGameState();
    state.budget = 5000;
    discoverPollitoFarm(state);
    expect(placeNode(state, 'dryer', 20, 18).ok).toBe(true);
    expect(placeNode(state, 'dryer', 22, 18).ok).toBe(true);
    expect(placeNode(state, 'packer', 25, 18).ok).toBe(true);
    const [dry1, dry2, pck] = state.nodes.slice(-3);

    const customPath: TileCoord[] = [
      { col: 20, row: 18 },
      { col: 20, row: 17 },
      { col: 21, row: 17 },
      { col: 22, row: 17 },
      { col: 23, row: 17 },
      { col: 24, row: 17 },
      { col: 25, row: 17 },
      { col: 25, row: 18 },
    ];
    expect(placeEdge(state, POLLITO_NODE_ID, dry1.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, dry1.id, pck.id, 'trail', customPath).ok).toBe(true);
    expect(placeEdge(state, pck.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

    expect(saveGameState(state, storage)).toBe(true);

    // Simular además en el JSON guardado una arista antigua sin `path` y una arista ilegal `dry1 -> dry2`
    const envelope = JSON.parse(storage.getItem(SAVE_STORAGE_KEY)!);
    delete envelope.state.edges[0].path;
    envelope.state.edges.push({
      id: 'legacy_illegal_sec_sec',
      from: dry1.id,
      to: dry2.id,
      kind: 'trail',
      weight: 3,
      capacity: 10,
      cost: 30,
      durability: 100,
      maxDurability: 100,
      crossedBiomes: ['meadow'],
      biomeCrossings: 0,
      toll: 0,
    });
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(envelope));

    const loaded = loadGameState((s) => {
      s.analysis = evaluateNetwork(s);
    }, storage);

    expect(loaded).not.toBeNull();
    // La arista ilegal SEC->SEC fue filtrada y las 3 válidas tienen path ortogonal válido
    expect(loaded!.edges).toHaveLength(3);
    expect(loaded!.edges.some((e) => e.id === 'legacy_illegal_sec_sec')).toBe(false);
    expect(loaded!.edges[1].path).toEqual(customPath);
    expect(loaded!.edges[0].path.length).toBeGreaterThanOrEqual(2);
    expect(loaded!.analysis.connected).toBe(true);
  });
});
