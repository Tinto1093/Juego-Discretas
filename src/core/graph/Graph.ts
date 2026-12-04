import type { EdgeId, GraphEdge, GraphNode, NodeId } from './types';

export class Graph {
  private readonly nodes = new Map<NodeId, GraphNode>();
  private readonly edges = new Map<EdgeId, GraphEdge>();
  private readonly outEdges = new Map<NodeId, EdgeId[]>();
  private readonly inEdges = new Map<NodeId, EdgeId[]>();

  addNode(node: GraphNode): void {
    if (this.nodes.has(node.id)) {
      throw new Error(`Node "${node.id}" already exists`);
    }
    this.nodes.set(node.id, { ...node });
    this.outEdges.set(node.id, []);
    this.inEdges.set(node.id, []);
  }

  removeNode(nodeId: NodeId): void {
    if (!this.nodes.has(nodeId)) return;

    const outgoing = [...(this.outEdges.get(nodeId) ?? [])];
    const incoming = [...(this.inEdges.get(nodeId) ?? [])];
    for (const edgeId of outgoing) {
      this.removeEdge(edgeId);
    }
    for (const edgeId of incoming) {
      this.removeEdge(edgeId);
    }

    this.nodes.delete(nodeId);
    this.outEdges.delete(nodeId);
    this.inEdges.delete(nodeId);
  }

  hasNode(nodeId: NodeId): boolean {
    return this.nodes.has(nodeId);
  }

  getNode(nodeId: NodeId): GraphNode | undefined {
    const node = this.nodes.get(nodeId);
    return node ? { ...node } : undefined;
  }

  getNodes(): GraphNode[] {
    return Array.from(this.nodes.values(), (node) => ({ ...node }));
  }

  addEdge(edge: GraphEdge): void {
    if (edge.from === edge.to) {
      throw new Error(`Self-loops are not allowed ("${edge.from}" -> "${edge.to}")`);
    }
    if (!this.nodes.has(edge.from)) {
      throw new Error(`Source node "${edge.from}" does not exist`);
    }
    if (!this.nodes.has(edge.to)) {
      throw new Error(`Target node "${edge.to}" does not exist`);
    }
    if (this.edges.has(edge.id)) {
      throw new Error(`Edge "${edge.id}" already exists`);
    }
    if (!Number.isFinite(edge.weight) || edge.weight <= 0) {
      throw new Error(`Edge "${edge.id}" weight must be strictly positive (> 0), got ${edge.weight}`);
    }
    if (!Number.isFinite(edge.capacity) || edge.capacity < 0) {
      throw new Error(`Edge "${edge.id}" capacity must be non-negative (>= 0), got ${edge.capacity}`);
    }

    const stored: GraphEdge = { ...edge };
    this.edges.set(edge.id, stored);
    this.outEdges.get(edge.from)!.push(edge.id);
    this.inEdges.get(edge.to)!.push(edge.id);
  }

  removeEdge(edgeId: EdgeId): void {
    const edge = this.edges.get(edgeId);
    if (!edge) return;

    this.edges.delete(edgeId);
    const outList = this.outEdges.get(edge.from);
    if (outList) {
      const idx = outList.indexOf(edgeId);
      if (idx !== -1) outList.splice(idx, 1);
    }
    const inList = this.inEdges.get(edge.to);
    if (inList) {
      const idx = inList.indexOf(edgeId);
      if (idx !== -1) inList.splice(idx, 1);
    }
  }

  getEdge(edgeId: EdgeId): GraphEdge | undefined {
    const edge = this.edges.get(edgeId);
    return edge ? { ...edge } : undefined;
  }

  getEdges(): GraphEdge[] {
    return Array.from(this.edges.values(), (edge) => ({ ...edge }));
  }

  getOutgoingEdges(nodeId: NodeId): GraphEdge[] {
    const ids = this.outEdges.get(nodeId) ?? [];
    return ids.map((id) => ({ ...this.edges.get(id)! }));
  }

  getIncomingEdges(nodeId: NodeId): GraphEdge[] {
    const ids = this.inEdges.get(nodeId) ?? [];
    return ids.map((id) => ({ ...this.edges.get(id)! }));
  }

  getParallelEdges(from: NodeId, to: NodeId): GraphEdge[] {
    return this.getOutgoingEdges(from).filter((edge) => edge.to === to);
  }

  updateEdgeCapacity(edgeId: EdgeId, capacity: number): void {
    const edge = this.edges.get(edgeId);
    if (!edge) {
      throw new Error(`Edge "${edgeId}" does not exist`);
    }
    if (!Number.isFinite(capacity) || capacity < 0) {
      throw new Error(`Edge "${edgeId}" capacity must be non-negative (>= 0), got ${capacity}`);
    }
    edge.capacity = capacity;
  }

  updateEdgeWeight(edgeId: EdgeId, weight: number): void {
    const edge = this.edges.get(edgeId);
    if (!edge) {
      throw new Error(`Edge "${edgeId}" does not exist`);
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new Error(`Edge "${edgeId}" weight must be strictly positive (> 0), got ${weight}`);
    }
    edge.weight = weight;
  }

  clone(): Graph {
    const copy = new Graph();
    for (const node of this.nodes.values()) {
      copy.addNode(node);
    }
    for (const edge of this.edges.values()) {
      copy.addEdge(edge);
    }
    return copy;
  }

  toUndirectedEdges(): GraphEdge[] {
    return this.getEdges();
  }
}
