import type { Graph } from './Graph';
import type { DijkstraPath, DijkstraResult, EdgeId, NodeId } from './types';

interface HeapItem {
  nodeId: NodeId;
  distance: number;
}

class MinHeap {
  private readonly items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    this.items.push(item);
    this.bubbleUp(this.items.length - 1);
  }

  pop(): HeapItem | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.items[parent].distance <= this.items[idx].distance) break;
      [this.items[parent], this.items[idx]] = [this.items[idx], this.items[parent]];
      idx = parent;
    }
  }

  private sinkDown(index: number): void {
    let idx = index;
    const len = this.items.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;

      if (left < len && this.items[left].distance < this.items[smallest].distance) {
        smallest = left;
      }
      if (right < len && this.items[right].distance < this.items[smallest].distance) {
        smallest = right;
      }
      if (smallest === idx) break;
      [this.items[idx], this.items[smallest]] = [this.items[smallest], this.items[idx]];
      idx = smallest;
    }
  }
}

export function runDijkstra(graph: Graph, source: NodeId): DijkstraResult {
  if (!graph.hasNode(source)) {
    throw new Error(`Source node "${source}" does not exist in graph`);
  }

  const distances = new Map<NodeId, number>();
  const previousEdge = new Map<NodeId, EdgeId | null>();

  for (const node of graph.getNodes()) {
    distances.set(node.id, Infinity);
    previousEdge.set(node.id, null);
  }
  distances.set(source, 0);

  const heap = new MinHeap();
  heap.push({ nodeId: source, distance: 0 });

  while (heap.size > 0) {
    const current = heap.pop()!;
    const knownDist = distances.get(current.nodeId) ?? Infinity;
    if (current.distance > knownDist) continue;

    for (const edge of graph.getOutgoingEdges(current.nodeId)) {
      const candidate = knownDist + edge.weight;
      const targetDist = distances.get(edge.to) ?? Infinity;
      if (candidate < targetDist) {
        distances.set(edge.to, candidate);
        previousEdge.set(edge.to, edge.id);
        heap.push({ nodeId: edge.to, distance: candidate });
      }
    }
  }

  const getPath = (target: NodeId): DijkstraPath => {
    const distance = distances.get(target) ?? Infinity;
    if (!graph.hasNode(target) || !Number.isFinite(distance)) {
      return {
        reachable: false,
        distance: Infinity,
        nodeIds: [],
        edgeIds: [],
      };
    }

    if (target === source) {
      return {
        reachable: true,
        distance: 0,
        nodeIds: [source],
        edgeIds: [],
      };
    }

    const edgeIds: EdgeId[] = [];
    const nodeIds: NodeId[] = [target];
    let cursor: NodeId = target;

    while (cursor !== source) {
      const edgeId = previousEdge.get(cursor);
      if (!edgeId) {
        return { reachable: false, distance: Infinity, nodeIds: [], edgeIds: [] };
      }
      const edge = graph.getEdge(edgeId);
      if (!edge) {
        return { reachable: false, distance: Infinity, nodeIds: [], edgeIds: [] };
      }
      edgeIds.push(edgeId);
      nodeIds.push(edge.from);
      cursor = edge.from;
    }

    edgeIds.reverse();
    nodeIds.reverse();

    return {
      reachable: true,
      distance,
      nodeIds,
      edgeIds,
    };
  };

  return {
    source,
    distances,
    previousEdge,
    getPath,
  };
}
