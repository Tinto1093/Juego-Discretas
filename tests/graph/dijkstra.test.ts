import { describe, expect, it } from 'vitest';
import { Graph, TERRAIN_WEIGHTS, runDijkstra } from '../../src/core/graph';

describe('Graph & Dijkstra', () => {
  it('calcula la ruta mínima ponderada usando pesos de terreno', () => {
    const g = new Graph();
    for (const id of ['s', 'a', 'b', 'c', 't']) {
      g.addNode({ id });
    }

    // Ruta directa cara por pantano + montaña: 4 + 6 = 10
    g.addEdge({ id: 'e_sa', from: 's', to: 'a', weight: TERRAIN_WEIGHTS.swamp, capacity: 10 });
    g.addEdge({ id: 'e_at', from: 'a', to: 't', weight: TERRAIN_WEIGHTS.mountain, capacity: 10 });

    // Desvío por carretera y pradera: 0.5 + 1 + 2 = 3.5
    g.addEdge({ id: 'e_sb', from: 's', to: 'b', weight: TERRAIN_WEIGHTS.road, capacity: 10 });
    g.addEdge({ id: 'e_bc', from: 'b', to: 'c', weight: TERRAIN_WEIGHTS.meadow, capacity: 10 });
    g.addEdge({ id: 'e_ct', from: 'c', to: 't', weight: TERRAIN_WEIGHTS.forest, capacity: 10 });

    const res = runDijkstra(g, 's');
    const path = res.getPath('t');

    expect(path.reachable).toBe(true);
    expect(path.distance).toBeCloseTo(3.5, 6);
    expect(path.nodeIds).toEqual(['s', 'b', 'c', 't']);
    expect(path.edgeIds).toEqual(['e_sb', 'e_bc', 'e_ct']);
  });

  it('rechaza pesos <= 0, capacidades < 0 y auto-lazos', () => {
    const g = new Graph();
    g.addNode({ id: 'a' });
    g.addNode({ id: 'b' });

    expect(() => g.addEdge({ id: 'bad0', from: 'a', to: 'b', weight: 0, capacity: 5 })).toThrow();
    expect(() => g.addEdge({ id: 'badNeg', from: 'a', to: 'b', weight: -1, capacity: 5 })).toThrow();
    expect(() => g.addEdge({ id: 'badCap', from: 'a', to: 'b', weight: 1, capacity: -2 })).toThrow();
    expect(() => g.addEdge({ id: 'self', from: 'a', to: 'a', weight: 1, capacity: 5 })).toThrow();
  });

  it('respeta la orientación dirigida (u -> v no implica v -> u)', () => {
    const g = new Graph();
    g.addNode({ id: 'u' });
    g.addNode({ id: 'v' });
    g.addEdge({ id: 'e_uv', from: 'u', to: 'v', weight: 1, capacity: 10 });

    const fromU = runDijkstra(g, 'u');
    const fromV = runDijkstra(g, 'v');

    expect(fromU.getPath('v').reachable).toBe(true);
    expect(fromV.getPath('u').reachable).toBe(false);
    expect(fromV.getPath('u').distance).toBe(Infinity);
  });

  it('selecciona exactamente el EdgeId más liviano entre aristas paralelas', () => {
    const g = new Graph();
    g.addNode({ id: 's' });
    g.addNode({ id: 't' });

    g.addEdge({ id: 'swamp_trail', from: 's', to: 't', weight: TERRAIN_WEIGHTS.swamp, capacity: 10 });
    g.addEdge({ id: 'road_shortcut', from: 's', to: 't', weight: TERRAIN_WEIGHTS.road, capacity: 10 });
    g.addEdge({ id: 'forest_trail', from: 's', to: 't', weight: TERRAIN_WEIGHTS.forest, capacity: 10 });

    const path = runDijkstra(g, 's').getPath('t');
    expect(path.reachable).toBe(true);
    expect(path.distance).toBeCloseTo(0.5, 6);
    expect(path.edgeIds).toEqual(['road_shortcut']);
  });

  it('produce rutas acíclicas incluso cuando el grafo contiene ciclos dirigidos', () => {
    const g = new Graph();
    for (const id of ['s', 'a', 'b', 't']) {
      g.addNode({ id });
    }
    g.addEdge({ id: 'sa', from: 's', to: 'a', weight: 1, capacity: 5 });
    g.addEdge({ id: 'ab', from: 'a', to: 'b', weight: 1, capacity: 5 });
    g.addEdge({ id: 'ba', from: 'b', to: 'a', weight: 0.5, capacity: 5 });
    g.addEdge({ id: 'bt', from: 'b', to: 't', weight: 2, capacity: 5 });

    const path = runDijkstra(g, 's').getPath('t');
    expect(path.reachable).toBe(true);
    expect(path.distance).toBeCloseTo(4, 6);
    expect(new Set(path.nodeIds).size).toBe(path.nodeIds.length);
  });
});
