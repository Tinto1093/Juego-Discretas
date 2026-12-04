import { describe, expect, it } from 'vitest';
import { Graph, runKruskalMST } from '../../src/core/graph';

describe('Kruskal MST (proyección no dirigida)', () => {
  it('construye el árbol de expansión mínima exacto ignorando dirección', () => {
    const g = new Graph();
    for (const id of ['a', 'b', 'c', 'd']) {
      g.addNode({ id });
    }

    g.addEdge({ id: 'ab', from: 'a', to: 'b', weight: 1, capacity: 10 });
    g.addEdge({ id: 'bc', from: 'b', to: 'c', weight: 2, capacity: 10 });
    g.addEdge({ id: 'da', from: 'd', to: 'a', weight: 3, capacity: 10 }); // entra d -> a
    g.addEdge({ id: 'ac', from: 'a', to: 'c', weight: 5, capacity: 10 });
    g.addEdge({ id: 'cd', from: 'c', to: 'd', weight: 4, capacity: 10 });

    const mst = runKruskalMST(g);
    expect(mst.isSpanning).toBe(true);
    expect(mst.componentCount).toBe(1);
    expect(mst.mstEdges.map((e) => e.id)).toEqual(['ab', 'bc', 'da']);
    expect(mst.totalWeight).toBeCloseTo(6, 6);
  });

  it('elige solo la arista de menor peso cuando hay aristas paralelas', () => {
    const g = new Graph();
    g.addNode({ id: 'u' });
    g.addNode({ id: 'v' });
    g.addEdge({ id: 'heavy', from: 'u', to: 'v', weight: 6, capacity: 5 });
    g.addEdge({ id: 'light', from: 'v', to: 'u', weight: 0.5, capacity: 5 });

    const mst = runKruskalMST(g);
    expect(mst.isSpanning).toBe(true);
    expect(mst.mstEdges).toHaveLength(1);
    expect(mst.mstEdges[0].id).toBe('light');
    expect(mst.totalWeight).toBeCloseTo(0.5, 6);
  });

  it('reporta componentes conexas cuando el grafo está desconectado', () => {
    const g = new Graph();
    for (const id of ['a', 'b', 'c', 'd']) {
      g.addNode({ id });
    }
    g.addEdge({ id: 'ab', from: 'a', to: 'b', weight: 2, capacity: 5 });
    g.addEdge({ id: 'cd', from: 'c', to: 'd', weight: 1.5, capacity: 5 });

    const mst = runKruskalMST(g);
    expect(mst.isSpanning).toBe(false);
    expect(mst.componentCount).toBe(2);
    expect(mst.totalWeight).toBeCloseTo(3.5, 6);
  });

  it('maneja grafo vacío y grafo con un solo nodo', () => {
    const empty = new Graph();
    const emptyRes = runKruskalMST(empty);
    expect(emptyRes.isSpanning).toBe(true);
    expect(emptyRes.componentCount).toBe(0);
    expect(emptyRes.totalWeight).toBe(0);

    const single = new Graph();
    single.addNode({ id: 's' });
    const singleRes = runKruskalMST(single);
    expect(singleRes.isSpanning).toBe(true);
    expect(singleRes.componentCount).toBe(1);
    expect(singleRes.mstEdges).toHaveLength(0);
  });
});
