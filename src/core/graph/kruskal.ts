import type { Graph } from './Graph';
import type { GraphEdge, KruskalResult, NodeId } from './types';

class DisjointSet {
  private readonly parent = new Map<NodeId, NodeId>();
  private readonly rank = new Map<NodeId, number>();
  private components = 0;

  constructor(nodeIds: NodeId[]) {
    for (const id of nodeIds) {
      this.parent.set(id, id);
      this.rank.set(id, 0);
      this.components += 1;
    }
  }

  get componentCount(): number {
    return this.components;
  }

  find(id: NodeId): NodeId {
    let root = id;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let cursor = id;
    while (cursor !== root) {
      const next = this.parent.get(cursor)!;
      this.parent.set(cursor, root);
      cursor = next;
    }
    return root;
  }

  union(a: NodeId, b: NodeId): boolean {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return false;

    const rankA = this.rank.get(rootA) ?? 0;
    const rankB = this.rank.get(rootB) ?? 0;
    if (rankA < rankB) {
      this.parent.set(rootA, rootB);
    } else if (rankA > rankB) {
      this.parent.set(rootB, rootA);
    } else {
      this.parent.set(rootB, rootA);
      this.rank.set(rootA, rankA + 1);
    }
    this.components -= 1;
    return true;
  }
}

export function runKruskalMST(graph: Graph): KruskalResult {
  const nodes = graph.getNodes();
  const dsu = new DisjointSet(nodes.map((n) => n.id));
  const sortedEdges = graph.toUndirectedEdges().sort((a, b) => {
    if (a.weight !== b.weight) return a.weight - b.weight;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const mstEdges: GraphEdge[] = [];
  let totalWeight = 0;

  for (const edge of sortedEdges) {
    if (dsu.union(edge.from, edge.to)) {
      mstEdges.push(edge);
      totalWeight += edge.weight;
    }
  }

  const componentCount = dsu.componentCount;
  const isSpanning = nodes.length <= 1 || componentCount === 1;

  return {
    mstEdges,
    totalWeight,
    componentCount,
    isSpanning,
  };
}
