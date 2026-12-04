import { describe, expect, it } from 'vitest';
import { Graph, runEdmondsKarp } from '../../src/core/graph';

describe('Edmonds-Karp (Flujo Máximo y Corte Mínimo)', () => {
  it('cumple el teorema Flujo Máximo = Capacidad del Corte Mínimo con paralelas y antiparalelas', () => {
    const g = new Graph();
    for (const id of ['s', 'a', 'b', 't']) {
      g.addNode({ id });
    }

    // Aristas paralelas s -> a (total 12)
    g.addEdge({ id: 'sa_1', from: 's', to: 'a', weight: 1, capacity: 7 });
    g.addEdge({ id: 'sa_2', from: 's', to: 'a', weight: 1.5, capacity: 5 });
    g.addEdge({ id: 'sb', from: 's', to: 'b', weight: 1, capacity: 8 });
    // Antiparalelas entre a y b
    g.addEdge({ id: 'ab', from: 'a', to: 'b', weight: 1, capacity: 4 });
    g.addEdge({ id: 'ba', from: 'b', to: 'a', weight: 1, capacity: 3 });
    // Salida hacia t
    g.addEdge({ id: 'at', from: 'a', to: 't', weight: 1, capacity: 6 });
    g.addEdge({ id: 'bt', from: 'b', to: 't', weight: 1, capacity: 11 });

    const res = runEdmondsKarp(g, 's', 't');

    const cutCapacity = Array.from(res.minCutEdgeIds).reduce(
      (sum, id) => sum + (g.getEdge(id)?.capacity ?? 0),
      0,
    );

    expect(res.maxFlow).toBe(17);
    expect(cutCapacity).toBe(res.maxFlow);
    expect(res.minCutS.has('s')).toBe(true);
    expect(res.minCutT.has('t')).toBe(true);
    for (const edgeId of res.minCutEdgeIds) {
      expect(res.saturatedEdgeIds.has(edgeId)).toBe(true);
    }
  });

  it('retorna flujo 0 en redes desconectadas o con aristas de capacidad 0', () => {
    const g = new Graph();
    for (const id of ['s', 'a', 't']) {
      g.addNode({ id });
    }
    g.addEdge({ id: 'sa', from: 's', to: 'a', weight: 1, capacity: 0 });

    const res = runEdmondsKarp(g, 's', 't');
    expect(res.maxFlow).toBe(0);
    expect(res.minCutS.has('s')).toBe(true);
    expect(res.minCutT.has('t')).toBe(true);
  });

  it('PROPIEDAD CLAVE: subir capacidad fuera de (S*, T*) NO aumenta |f*|; solo ampliar corte o añadir dron S*->T* lo sube', () => {
    const buildBottleNeckNetwork = (): Graph => {
      const g = new Graph();
      for (const id of ['s', 'd1', 'd2', 'p1', 'p2', 't']) {
        g.addNode({ id });
      }

      // Amplia entrada en S* (total 40)
      g.addEdge({ id: 's_d1', from: 's', to: 'd1', weight: 1, capacity: 20 });
      g.addEdge({ id: 's_d2', from: 's', to: 'd2', weight: 1, capacity: 20 });

      // Cuello de botella real entre secaderos (d1, d2) y empaque (p1, p2): suma = 14
      g.addEdge({ id: 'd1_p1', from: 'd1', to: 'p1', weight: 2, capacity: 8 });
      g.addEdge({ id: 'd2_p2', from: 'd2', to: 'p2', weight: 2, capacity: 6 });

      // Amplia salida en T* (total 40)
      g.addEdge({ id: 'p1_t', from: 'p1', to: 't', weight: 1, capacity: 20 });
      g.addEdge({ id: 'p2_t', from: 'p2', to: 't', weight: 1, capacity: 20 });
      // Enlace interno en T* para verificar aristas internas en T*
      g.addEdge({ id: 'p1_p2', from: 'p1', to: 'p2', weight: 1, capacity: 5 });

      return g;
    };

    const baseGraph = buildBottleNeckNetwork();
    const baseRes = runEdmondsKarp(baseGraph, 's', 't');

    expect(baseRes.maxFlow).toBe(14);
    expect(baseRes.minCutEdgeIds).toEqual(new Set(['d1_p1', 'd2_p2']));
    expect(baseRes.minCutS).toEqual(new Set(['s', 'd1', 'd2']));
    expect(baseRes.minCutT).toEqual(new Set(['p1', 'p2', 't']));

    // 1. Aumentar capacidad en TODA arista que NO cruza de S* a T* debe dejar |f*| invariante
    for (const edge of baseGraph.getEdges()) {
      if (baseRes.minCutEdgeIds.has(edge.id)) continue;
      const cloned = baseGraph.clone();
      cloned.updateEdgeCapacity(edge.id, edge.capacity + 100);
      const after = runEdmondsKarp(cloned, 's', 't');
      expect(after.maxFlow).toBe(baseRes.maxFlow);
    }

    // 2. Ampliar una arista que SÍ pertenece al corte mínimo (S* -> T*) sí aumenta |f*|
    const widenedCut = baseGraph.clone();
    widenedCut.updateEdgeCapacity('d1_p1', 8 + 5);
    expect(runEdmondsKarp(widenedCut, 's', 't').maxFlow).toBe(19);

    // 3. Añadir un dron (nueva arista aérea desde u ∈ S* hacia v ∈ T*) también aumenta |f*|
    const withDrone = baseGraph.clone();
    withDrone.addEdge({
      id: 'drone_d2_t',
      from: 'd2',
      to: 't',
      weight: 1,
      capacity: 6,
      kind: 'drone',
    });
    expect(runEdmondsKarp(withDrone, 's', 't').maxFlow).toBe(20);
  });
});
