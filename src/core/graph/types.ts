export type NodeId = string;
export type EdgeId = string;

export type TerrainType = 'road' | 'meadow' | 'forest' | 'desert' | 'swamp' | 'mountain';

export const TERRAIN_WEIGHTS: Record<TerrainType, number> = {
  road: 0.5,
  meadow: 1,
  desert: 1.5,
  forest: 2,
  swamp: 4,
  mountain: 6,
};

export type EdgeKind = 'trail' | 'road' | 'bridge' | 'drone';

export interface GraphNode {
  id: NodeId;
  label?: string;
  x?: number;
  y?: number;
}

export interface GraphEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId;
  weight: number;
  capacity: number;
  kind?: EdgeKind;
}

export interface DijkstraPath {
  reachable: boolean;
  distance: number;
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
}

export interface DijkstraResult {
  source: NodeId;
  distances: Map<NodeId, number>;
  previousEdge: Map<NodeId, EdgeId | null>;
  getPath(target: NodeId): DijkstraPath;
}

export interface KruskalResult {
  mstEdges: GraphEdge[];
  totalWeight: number;
  componentCount: number;
  isSpanning: boolean;
}

export interface EdmondsKarpResult {
  source: NodeId;
  sink: NodeId;
  maxFlow: number;
  edgeFlows: Map<EdgeId, number>;
  saturatedEdgeIds: Set<EdgeId>;
  minCutS: Set<NodeId>;
  minCutT: Set<NodeId>;
  minCutEdgeIds: Set<EdgeId>;
}
