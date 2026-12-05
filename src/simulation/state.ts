import type { EdgeId, EdgeKind, NodeId } from '../core/graph';
import {
  CYCLE_DURATION_SEC,
  INITIAL_BUDGET,
  INITIAL_REPUTATION,
  MILESTONES,
  type NodeKind,
} from './constants';
import { createValleyMap, type WorldMap } from './map';

export type ToolMode =
  | 'select'
  | 'source'
  | 'dryer'
  | 'packer'
  | 'market'
  | 'trail'
  | 'delete';

export type ViewMode = 'town' | 'network' | 'interior';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type InteriorKind =
  | 'player_house'
  | 'carlitos_house'
  | 'post_office'
  | 'pollito_farm'
  | 'source'
  | 'dryer'
  | 'packer'
  | 'market';

export interface CustomerReview {
  id: string;
  author: string;
  stars: number; // 1..5
  quality: number; // 0..100
  comment: string;
  isComplaint: boolean;
  step: number;
  sourceLabel: string;
}

export interface NpcDialogueOption {
  id: string;
  label: string;
  action: 'collect_pollito' | 'register_carlitos' | 'open_pc' | 'close';
}

export interface NpcDialogueState {
  npcId: 'carlitos' | 'pollito' | 'police';
  speaker: string;
  subtitle: string;
  spriteId: 'char_carlitos' | 'char_pollito' | 'npc_police';
  text: string;
  options: NpcDialogueOption[];
}

export interface MailboxState {
  id: string;
  name: string;
  col: number;
  row: number;
  heat: number; // 0..100
  lockedCycles: number;
}

export interface TownState {
  playerX: number; // tile units (float, e.g. 5.5)
  playerY: number;
  facing: Direction;
  walkPhase: number;
  isMoving: boolean;
  rawMushrooms: number;
  rawQuality: number;
  registeredOrders: number;
  registeredQuality: number;
  manualDispatches: number;
  mailboxes: MailboxState[];
  lastMailboxId: string | null;
  suspicion: number; // 0..100
}

export interface InteriorState {
  kind: InteriorKind;
  nodeId: NodeId | null;
  returnView: 'town' | 'network';
  playerX: number; // tile units in 10x7 room
  playerY: number;
  facing: Direction;
  walkPhase: number;
  isMoving: boolean;
}

export interface SimNode {
  id: NodeId;
  kind: NodeKind;
  col: number;
  row: number;
  label: string;
  qualityLevel: number;
  capacityLevel: number;
}

export interface SimEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId;
  kind: EdgeKind;
  weight: number;
  capacity: number;
  cost: number;
}

export interface NetworkAnalysis {
  hasSourceAndMarket: boolean;
  connected: boolean;
  shortestPathDistance: number;
  shortestPathEdgeIds: Set<EdgeId>;
  shortestPathNodeIds: NodeId[];
  maxFlow: number;
  edgeFlows: Map<EdgeId, number>;
  saturatedEdgeIds: Set<EdgeId>;
  minCutS: Set<NodeId>;
  minCutT: Set<NodeId>;
  minCutEdgeIds: Set<EdgeId>;
  builtMstWeight: number;
  totalBuiltWeight: number;
  theoreticalMstWeight: number;
  infraEfficiencyPct: number | null;
  marginPerUnit: number;
  productQuality: number;
  effectiveSalePrice: number;
}

export interface CycleReport {
  cycleNumber: number;
  delivered: number;
  demand: number;
  revenue: number;
  marginPerUnit: number;
  bottleneckCount: number;
}

export interface GameState {
  map: WorldMap;
  nodes: SimNode[];
  edges: SimEdge[];
  nextNodeSeq: number;
  nextEdgeSeq: number;
  budget: number;
  totalDelivered: number;
  totalRevenue: number;
  cycleCount: number;
  cycleProgress: number;
  cycleDuration: number;
  paused: boolean;
  speedMultiplier: 1 | 2;
  milestoneIndex: number;
  milestoneStreak: number;
  milestoneCompleted: boolean;
  activeTool: ToolMode;
  selectedEdgeStartNodeId: NodeId | null;
  selectedNodeId: NodeId | null;
  altHeld: boolean;
  altLocked: boolean;
  lastCycleReport: CycleReport | null;
  statusMessage: string;
  analysis: NetworkAnalysis;
  viewMode: ViewMode;
  previousViewMode: 'town' | 'network';
  reputation: number;
  unlockedWebNodes: string[];
  reviews: CustomerReview[];
  carlitosPcOpen: boolean;
  graphModalOpen: boolean;
  activeDialogue: NpcDialogueState | null;
  town: TownState;
  interior: InteriorState | null;
}

export function createEmptyAnalysis(): NetworkAnalysis {
  return {
    hasSourceAndMarket: false,
    connected: false,
    shortestPathDistance: Infinity,
    shortestPathEdgeIds: new Set(),
    shortestPathNodeIds: [],
    maxFlow: 0,
    edgeFlows: new Map(),
    saturatedEdgeIds: new Set(),
    minCutS: new Set(),
    minCutT: new Set(),
    minCutEdgeIds: new Set(),
    builtMstWeight: 0,
    totalBuiltWeight: 0,
    theoreticalMstWeight: 0,
    infraEfficiencyPct: null,
    marginPerUnit: 0,
    productQuality: 0,
    effectiveSalePrice: 0,
  };
}

export function createInitialGameState(): GameState {
  return {
    map: createValleyMap(),
    nodes: [],
    edges: [],
    nextNodeSeq: 1,
    nextEdgeSeq: 1,
    budget: INITIAL_BUDGET,
    totalDelivered: 0,
    totalRevenue: 0,
    cycleCount: 0,
    cycleProgress: 0,
    cycleDuration: CYCLE_DURATION_SEC,
    paused: false,
    speedMultiplier: 1,
    milestoneIndex: 0,
    milestoneStreak: 0,
    milestoneCompleted: false,
    activeTool: 'source',
    selectedEdgeStartNodeId: null,
    selectedNodeId: null,
    altHeld: false,
    altLocked: false,
    lastCycleReport: null,
    statusMessage: `Coloca un Bosque (s) o recorre el pueblo para empezar el ${MILESTONES[0].name}.`,
    analysis: createEmptyAnalysis(),
    viewMode: 'town',
    previousViewMode: 'town',
    reputation: INITIAL_REPUTATION,
    unlockedWebNodes: [],
    reviews: [],
    carlitosPcOpen: false,
    graphModalOpen: false,
    activeDialogue: null,
    town: {
      playerX: 5.5,
      playerY: 8.5,
      facing: 'down',
      walkPhase: 0,
      isMoving: false,
      rawMushrooms: 0,
      rawQuality: 0,
      registeredOrders: 0,
      registeredQuality: 0,
      manualDispatches: 0,
      mailboxes: [
        { id: 'mb_norte', name: 'Buzón Norte', col: 8, row: 7, heat: 0, lockedCycles: 0 },
        { id: 'mb_plaza', name: 'Buzón Central', col: 12, row: 14, heat: 0, lockedCycles: 0 },
        { id: 'mb_este', name: 'Buzón Este', col: 20, row: 8, heat: 0, lockedCycles: 0 },
        { id: 'mb_sur', name: 'Buzón Laguna', col: 13, row: 16, heat: 0, lockedCycles: 0 },
      ],
      lastMailboxId: null,
      suspicion: 0,
    },
    interior: null,
  };
}

export function isAltVisionActive(state: GameState): boolean {
  return state.altHeld || state.altLocked;
}
