import type { Graph } from './Graph';
import type { EdgeId, EdmondsKarpResult, NodeId } from './types';

const EPS = 1e-9;

interface ResidualArc {
  to: NodeId;
  residual: number;
  edgeId: EdgeId;
  isForward: boolean;
}

export function runEdmondsKarp(
  graph: Graph,
  source: NodeId,
  sink: NodeId,
): EdmondsKarpResult {
  if (!graph.hasNode(source)) {
    throw new Error(`Source node "${source}" does not exist in graph`);
  }
  if (!graph.hasNode(sink)) {
    throw new Error(`Sink node "${sink}" does not exist in graph`);
  }
  if (source === sink) {
    throw new Error(`Source and sink must be distinct nodes ("${source}")`);
  }

  const nodes = graph.getNodes();
  const edges = graph.getEdges();

  const adj = new Map<NodeId, number[]>();
  for (const node of nodes) {
    adj.set(node.id, []);
  }

  const arcs: ResidualArc[] = [];
  const forwardArcIndex = new Map<EdgeId, number>();

  for (const edge of edges) {
    const fwdIdx = arcs.length;
    arcs.push({
      to: edge.to,
      residual: edge.capacity,
      edgeId: edge.id,
      isForward: true,
    });
    arcs.push({
      to: edge.from,
      residual: 0,
      edgeId: edge.id,
      isForward: false,
    });

    adj.get(edge.from)!.push(fwdIdx);
    adj.get(edge.to)!.push(fwdIdx + 1);
    forwardArcIndex.set(edge.id, fwdIdx);
  }

  let maxFlow = 0;

  while (true) {
    const parentNode = new Map<NodeId, NodeId>();
    const parentArc = new Map<NodeId, number>();
    const visited = new Set<NodeId>([source]);
    const queue: NodeId[] = [source];
    let head = 0;
    let foundSink = false;

    while (head < queue.length && !foundSink) {
      const u = queue[head++];
      for (const arcIdx of adj.get(u) ?? []) {
        const arc = arcs[arcIdx];
        if (!visited.has(arc.to) && arc.residual > EPS) {
          visited.add(arc.to);
          parentNode.set(arc.to, u);
          parentArc.set(arc.to, arcIdx);
          if (arc.to === sink) {
            foundSink = true;
            break;
          }
          queue.push(arc.to);
        }
      }
    }

    if (!foundSink) break;

    let bottleneck = Infinity;
    let cursor: NodeId = sink;
    while (cursor !== source) {
      const arcIdx = parentArc.get(cursor)!;
      bottleneck = Math.min(bottleneck, arcs[arcIdx].residual);
      cursor = parentNode.get(cursor)!;
    }

    cursor = sink;
    while (cursor !== source) {
      const arcIdx = parentArc.get(cursor)!;
      arcs[arcIdx].residual -= bottleneck;
      arcs[arcIdx ^ 1].residual += bottleneck;
      cursor = parentNode.get(cursor)!;
    }

    maxFlow += bottleneck;
  }

  const edgeFlows = new Map<EdgeId, number>();
  const saturatedEdgeIds = new Set<EdgeId>();

  for (const edge of edges) {
    const fwdIdx = forwardArcIndex.get(edge.id)!;
    const rawFlow = edge.capacity - arcs[fwdIdx].residual;
    const flow = rawFlow <= EPS ? 0 : Math.min(edge.capacity, rawFlow);
    edgeFlows.set(edge.id, flow);

    if (edge.capacity > EPS && flow >= edge.capacity - EPS) {
      saturatedEdgeIds.add(edge.id);
    }
  }

  // BFS final sobre el grafo residual para determinar la partición (S*, T*)
  const minCutS = new Set<NodeId>([source]);
  const cutQueue: NodeId[] = [source];
  let cutHead = 0;

  while (cutHead < cutQueue.length) {
    const u = cutQueue[cutHead++];
    for (const arcIdx of adj.get(u) ?? []) {
      const arc = arcs[arcIdx];
      if (!minCutS.has(arc.to) && arc.residual > EPS) {
        minCutS.add(arc.to);
        cutQueue.push(arc.to);
      }
    }
  }

  const minCutT = new Set<NodeId>();
  for (const node of nodes) {
    if (!minCutS.has(node.id)) {
      minCutT.add(node.id);
    }
  }

  const minCutEdgeIds = new Set<EdgeId>();
  for (const edge of edges) {
    if (minCutS.has(edge.from) && minCutT.has(edge.to)) {
      minCutEdgeIds.add(edge.id);
    }
  }

  return {
    source,
    sink,
    maxFlow,
    edgeFlows,
    saturatedEdgeIds,
    minCutS,
    minCutT,
    minCutEdgeIds,
  };
}
