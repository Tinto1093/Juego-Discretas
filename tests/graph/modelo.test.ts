// Comprueba en el código los resultados de docs/modelo.md.
import { describe, expect, it } from 'vitest';
import {
  Graph,
  TERRAIN_WEIGHTS,
  runEdmondsKarp,
  runKruskalMST,
  validateDag,
} from '../../src/core/graph';
import { LOGISTICS_DAG_NODES } from '../../src/simulation/logisticsTree';
import { WEB_DAG_NODES } from '../../src/simulation/webTree';
import { computeMilestoneDemand, NODE_SPECS, type NodeKind } from '../../src/simulation/constants';
import { isValidStageLink } from '../../src/simulation/engine';
import {
  computeEdgeMetrics,
  createValleyMap,
  validateTilePath,
  type TileCoord,
} from '../../src/simulation/map';

const KINDS: NodeKind[] = ['source', 'dryer', 'packer', 'market'];

// Generador determinista para que las pruebas no cambien entre corridas.
function rng(seed: number): () => number {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

describe('Proposición 1: relación R estricta por etapas consecutivas y paso obligado por secadero y empaque', () => {
  it('R coincide exactamente con σ(b) − σ(a) = 1 (prohíbe SEC->SEC y EMP->EMP)', () => {
    for (const a of KINDS) {
      for (const b of KINDS) {
        const diff = NODE_SPECS[b].stage - NODE_SPECS[a].stage;
        const expected = diff === 1;
        expect(isValidStageLink(a, b).ok).toBe(expected);
      }
    }
    expect(isValidStageLink('dryer', 'dryer').ok).toBe(false);
    expect(isValidStageLink('packer', 'packer').ok).toBe(false);
  });

  it('sin secaderos (o sin empaques) no hay camino de bosque a mercado', () => {
    for (const removed of ['dryer', 'packer'] as NodeKind[]) {
      const allowed = KINDS.filter((k) => k !== removed);
      const reached = new Set<NodeKind>(['source']);
      const queue: NodeKind[] = ['source'];
      while (queue.length > 0) {
        const u = queue.shift()!;
        for (const v of allowed) {
          if (!reached.has(v) && isValidStageLink(u, v).ok) {
            reached.add(v);
            queue.push(v);
          }
        }
      }
      expect(reached.has('market')).toBe(false);
    }
  });
});

describe('Sección 2.4: caminos discretos ortogonales y suma exacta de pesos por casilla', () => {
  it('el peso de una ruta es exactamente la suma de los pesos individuales de sus casillas y rechaza diagonales/lazos', () => {
    const map = createValleyMap();
    // Configurar un pequeño tablero controlado alrededor de (10..12, 10..11)
    map.cells[10][10].terrain = 'meadow'; // 1
    map.cells[10][11].terrain = 'mountain'; // 6
    map.cells[10][12].terrain = 'meadow'; // 1
    map.cells[11][10].terrain = 'meadow'; // 1
    map.cells[11][11].terrain = 'forest'; // 2
    map.cells[11][12].terrain = 'meadow'; // 1

    const from: TileCoord = { col: 10, row: 10 };
    const to: TileCoord = { col: 12, row: 10 };

    // Ruta recta por montaña: (10,10)[1] -> (11,10)[6] -> (12,10)[1] => 1 + 6 + 1 = 8
    const mountainPath: TileCoord[] = [
      { col: 10, row: 10 },
      { col: 11, row: 10 },
      { col: 12, row: 10 },
    ];
    expect(validateTilePath(map, from, to, mountainPath).ok).toBe(true);
    const mDirect = computeEdgeMetrics(map, from, to, 'trail', undefined, mountainPath);
    expect(mDirect.weight).toBe(
      TERRAIN_WEIGHTS.meadow + TERRAIN_WEIGHTS.mountain + TERRAIN_WEIGHTS.meadow,
    );
    expect(mDirect.weight).toBe(8);
    expect(mDirect.biomeCrossings).toBe(2);

    // Rodeo discreto por abajo: (10,10)[1] -> (10,11)[1] -> (11,11)[2] -> (12,11)[1] -> (12,10)[1] => 6 < 8
    const detourPath: TileCoord[] = [
      { col: 10, row: 10 },
      { col: 10, row: 11 },
      { col: 11, row: 11 },
      { col: 12, row: 11 },
      { col: 12, row: 10 },
    ];
    expect(validateTilePath(map, from, to, detourPath).ok).toBe(true);
    const mDetour = computeEdgeMetrics(map, from, to, 'trail', undefined, detourPath);
    expect(mDetour.weight).toBe(1 + 1 + 2 + 1 + 1);
    expect(mDetour.weight).toBeLessThan(mDirect.weight);

    // Rechaza paso en diagonal y casillas repetidas
    expect(
      validateTilePath(map, from, to, [
        { col: 10, row: 10 },
        { col: 11, row: 11 }, // diagonal!
        { col: 12, row: 10 },
      ]).ok,
    ).toBe(false);
    expect(
      validateTilePath(map, from, to, [
        { col: 10, row: 10 },
        { col: 11, row: 10 },
        { col: 10, row: 10 }, // repetida!
        { col: 11, row: 10 },
        { col: 12, row: 10 },
      ]).ok,
    ).toBe(false);
  });
});

describe('Proposición 2: D_n = 15·2^n − 10', () => {
  it('la recurrencia del código coincide con la fórmula cerrada', () => {
    expect([1, 2, 3, 4].map(computeMilestoneDemand)).toEqual([20, 50, 110, 230]);
    for (let n = 1; n <= 20; n++) {
      expect(computeMilestoneDemand(n)).toBe(15 * 2 ** n - 10);
    }
  });
});

// Red por etapas como la del juego: bosques -> secaderos -> empaques -> mercados.
function randomStagedNetwork(seed: number): Graph {
  const rand = rng(seed);
  const g = new Graph();
  const layers: string[][] = [['s0', 's1'], ['d0', 'd1', 'd2'], ['p0', 'p1'], ['t0', 't1']];
  for (const layer of layers) for (const id of layer) g.addNode({ id });
  for (const id of ['S', 'T']) g.addNode({ id });
  for (const id of layers[0]) g.addEdge({ id: `S_${id}`, from: 'S', to: id, weight: 1, capacity: 1_000_000 });
  for (const id of layers[3]) g.addEdge({ id: `${id}_T`, from: id, to: 'T', weight: 1, capacity: 1_000_000 });

  let n = 0;
  for (let i = 0; i < 3; i++) {
    for (const u of layers[i]) {
      for (const v of layers[i + 1]) {
        if (rand() < 0.7) {
          g.addEdge({ id: `e${n++}`, from: u, to: v, weight: 1, capacity: 10 + 5 * Math.floor(rand() * 4) });
        }
      }
    }
  }
  return g;
}

describe('Teorema 4: el corte mínimo es el único lugar donde invertir', () => {
  it('|f*| = c(S*,T*) y mejorar aristas fuera del corte no cambia el flujo máximo', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = randomStagedNetwork(seed);
      const res = runEdmondsKarp(g, 'S', 'T');
      const cut = Array.from(res.minCutEdgeIds).reduce((acc, id) => acc + g.getEdge(id)!.capacity, 0);
      expect(cut).toBe(res.maxFlow);

      // Parte 2: las aristas virtuales nunca están en el corte.
      for (const id of res.minCutEdgeIds) {
        expect(id.startsWith('S_') || id.endsWith('_T')).toBe(false);
      }

      // Parte 3: subir +5 todas las aristas reales que no cruzan de S* a T*.
      const upgraded = g.clone();
      for (const e of upgraded.getEdges()) {
        if (!res.minCutEdgeIds.has(e.id) && e.capacity < 1_000_000) {
          upgraded.updateEdgeCapacity(e.id, e.capacity + 5);
        }
      }
      expect(runEdmondsKarp(upgraded, 'S', 'T').maxFlow).toBe(res.maxFlow);
    }
  });
});

describe('Proposición 5: la red construida pesa al menos lo que el MST', () => {
  it('el peso de un sendero no depende del sentido', () => {
    const map = createValleyMap();
    const rand = rng(7);
    for (let i = 0; i < 200; i++) {
      const a = { col: Math.floor(rand() * map.cols), row: Math.floor(rand() * map.rows) };
      const b = { col: Math.floor(rand() * map.cols), row: Math.floor(rand() * map.rows) };
      expect(computeEdgeMetrics(map, a, b).weight).toBe(computeEdgeMetrics(map, b, a).weight);
    }
  });

  it('cualquier árbol de expansión de senderos pesa ≥ w(MST)', () => {
    const map = createValleyMap();
    const rand = rng(11);
    for (let trial = 0; trial < 20; trial++) {
      const cells = Array.from({ length: 6 }, () => ({
        col: Math.floor(rand() * map.cols),
        row: Math.floor(rand() * map.rows),
      }));
      const w = (i: number, j: number) => computeEdgeMetrics(map, cells[i], cells[j]).weight;

      const complete = new Graph();
      cells.forEach((_, i) => complete.addNode({ id: `v${i}` }));
      for (let i = 0; i < cells.length; i++) {
        for (let j = i + 1; j < cells.length; j++) {
          complete.addEdge({ id: `k${i}_${j}`, from: `v${i}`, to: `v${j}`, weight: w(i, j), capacity: 1 });
        }
      }
      const mst = runKruskalMST(complete).totalWeight;

      // Árbol aleatorio: cada nodo i > 0 se une a uno anterior.
      let tree = 0;
      for (let i = 1; i < cells.length; i++) tree += w(Math.floor(rand() * i), i);
      expect(tree).toBeGreaterThanOrEqual(mst - 1e-9);
    }
  });
});

describe('Proposición 6: los dos árboles de progresión son DAG', () => {
  it('el árbol web (18) y el de logística (19) son acíclicos y sin prerrequisitos faltantes', () => {
    expect(WEB_DAG_NODES).toHaveLength(18);
    expect(LOGISTICS_DAG_NODES).toHaveLength(19);
    for (const tree of [WEB_DAG_NODES, LOGISTICS_DAG_NODES]) {
      const res = validateDag(tree);
      expect(res.isDag).toBe(true);
      expect(res.topoOrder).toHaveLength(tree.length);
    }
  });
});
