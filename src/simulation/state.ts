import type { EdgeId, EdgeKind, NodeId, TerrainType } from '../core/graph';
import type { SpriteId } from '../render/spriteRegistry';
import {
  getDayNumber,
  CYCLE_DURATION_SEC,
  INITIAL_BUDGET,
  INITIAL_REPUTATION,
  MILESTONES,
  POLICE_PATROL_ROUTES,
  TOWN_MAILBOX_DEFS,
  TOWN_NODE_ID,
  ZONE_PRODUCER_DEFS,
  type NodeKind,
  type PolicePatrolTemplate,
} from './constants';
import { createValleyMap, type TileCoord, type WorldMap } from './map';

export type ToolMode =
  | 'select'
  | 'dryer'
  | 'packer'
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

export type NodeEnvironmentKind =
  | 'town'
  | 'pollito_farm'
  | 'source'
  | 'dryer'
  | 'packer'
  | 'market';

export type TutorialStep =
  | 'talk_carlitos'
  | 'discover_pollito'
  | 'visit_pollito'
  | 'connect_network'
  | 'completed';

/** Noticia del imperio para el panel de notificaciones (la más reciente primero). */
export interface NewsItem {
  id: string;
  day: number;
  title: string;
  text: string;
}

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
  action: 'collect_pollito' | 'register_carlitos' | 'discover_pollito' | 'open_pc' | 'sleep' | 'close';
}

export interface NpcDialogueState {
  npcId: string;
  speaker: string;
  subtitle: string;
  spriteId: SpriteId;
  text: string;
  options: NpcDialogueOption[];
}

export interface GameSettings {
  typewriterEnabled: boolean;
}

export interface MailboxState {
  id: string;
  name: string;
  col: number;
  row: number;
  heat: number; // 0..100
  lockedCycles: number;
}

export interface PoliceOfficerState {
  id: string;
  name: string;
  x: number;
  y: number;
  facing: 'up' | 'down' | 'left' | 'right';
  walkPhase: number;
  speed: number;
  waypoints: Array<{ col: number; row: number }>;
  waypointIdx: number;
  waitTimer: number;
  alertState: 'patrol' | 'investigate' | 'alert';
  visionRange: number;
  targetMailboxId: string | null;
}

export function createPoliceOfficerFromTemplate(
  template: PolicePatrolTemplate,
): PoliceOfficerState {
  const start = template.waypoints[0] ?? { col: 21, row: 14 };
  return {
    id: template.id,
    name: template.name,
    x: start.col + 0.5,
    y: start.row + 0.5,
    facing: 'down',
    walkPhase: 0,
    speed: template.speed,
    waypoints: template.waypoints.map((wp) => ({ col: wp.col, row: wp.row })),
    waypointIdx: 0,
    waitTimer: 0,
    alertState: 'patrol',
    visionRange: template.visionRange,
    targetMailboxId: null,
  };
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
  houseHeat: number; // 0..100
  houseVisitStreak: number;
  houseLastVisitCycle: number;
  officers: PoliceOfficerState[];
  restaurantInaugurated: boolean;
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
  fixed?: boolean;
  environmentKind: NodeEnvironmentKind;
  discovered: boolean;
}

export interface SimEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId;
  kind: EdgeKind;
  path: TileCoord[];
  weight: number;
  capacity: number;
  cost: number;
  durability: number;
  maxDurability: number;
  crossedBiomes: TerrainType[];
  biomeCrossings: number;
  toll: number;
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

export interface MoodTracker {
  peakBudgetBaseline: number;
  peakReputationBaseline: number;
  moneyRushCycles: number;
  fameRushCycles: number;
  lastRushSource: 'money' | 'fame' | null;
}

export interface CycleReport {
  cycleNumber: number;
  delivered: number;
  demand: number;
  revenue: number;
  marginPerUnit: number;
  bottleneckCount: number;
  tollsPaid: number;
  autoSoldOrders?: number;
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
  draftEdgePath: TileCoord[];
  selectedNodeId: NodeId | null;
  altHeld: boolean;
  altLocked: boolean;
  lastCycleReport: CycleReport | null;
  statusMessage: string;
  analysis: NetworkAnalysis;
  viewMode: ViewMode;
  previousViewMode: 'town' | 'network';
  currentNodeId: NodeId;
  tutorialStep: TutorialStep;
  reputation: number;
  unlockedWebNodes: string[];
  unlockedLogisticsNodes: string[];
  reviews: CustomerReview[];
  news: NewsItem[];
  carlitosPcOpen: boolean;
  graphModalOpen: boolean;
  characterMenuOpen: boolean;
  playerAppOpen: boolean;
  welcomeOpen: boolean;
  welcomeSeen: boolean;
  titleMenuOpen: boolean;
  introOpen: boolean;
  introSeen: boolean;
  debugMode: boolean;
  settings: GameSettings;
  activeDialogue: NpcDialogueState | null;
  moodTracker: MoodTracker;
  town: TownState;
  interior: InteriorState | null;
}

/** Publica una noticia una sola vez por id. La policía sabe de los hongos desde la primera. */
export function pushNews(state: GameState, id: string, title: string, text: string): void {
  if (state.news.some((n) => n.id === id)) return;
  state.news = [{ id, day: getDayNumber(state.cycleCount), title, text }, ...state.news].slice(0, 30);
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
  const map = createValleyMap();
  const townNode: SimNode = {
    id: TOWN_NODE_ID,
    kind: 'market',
    col: 30,
    row: 19,
    label: 'Pueblo Capicúa',
    qualityLevel: 0,
    capacityLevel: 0,
    fixed: true,
    environmentKind: 'town',
    discovered: true,
  };
  const zoneProducerNodes: SimNode[] = ZONE_PRODUCER_DEFS.map((def) => ({
    id: def.id,
    kind: 'source',
    col: def.col,
    row: def.row,
    label: def.label,
    qualityLevel: 0,
    capacityLevel: 0,
    fixed: true,
    environmentKind: def.environmentKind,
    discovered: false,
  }));

  return {
    map,
    nodes: [townNode, ...zoneProducerNodes],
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
    activeTool: 'select',
    selectedEdgeStartNodeId: null,
    draftEdgePath: [],
    selectedNodeId: null,
    altHeld: false,
    altLocked: false,
    lastCycleReport: null,
    statusMessage: `Habla con Carlitos en Pueblo Capicúa para descubrir a tu primer proveedor (${MILESTONES[0].name}).`,
    analysis: createEmptyAnalysis(),
    viewMode: 'interior',
    previousViewMode: 'town',
    currentNodeId: TOWN_NODE_ID,
    tutorialStep: 'talk_carlitos',
    reputation: INITIAL_REPUTATION,
    unlockedWebNodes: [],
    unlockedLogisticsNodes: [],
    reviews: [],
    news: [],
    carlitosPcOpen: false,
    graphModalOpen: false,
    characterMenuOpen: false,
    playerAppOpen: false,
    welcomeOpen: true,
    welcomeSeen: false,
    titleMenuOpen: true,
    introOpen: true,
    introSeen: false,
    debugMode: false,
    settings: {
      typewriterEnabled: true,
    },
    activeDialogue: null,
    moodTracker: {
      peakBudgetBaseline: INITIAL_BUDGET,
      peakReputationBaseline: INITIAL_REPUTATION,
      moneyRushCycles: 0,
      fameRushCycles: 0,
      lastRushSource: null,
    },
    town: {
      playerX: 7.5,
      playerY: 9.2,
      facing: 'down',
      walkPhase: 0,
      isMoving: false,
      rawMushrooms: 0,
      rawQuality: 0,
      registeredOrders: 0,
      registeredQuality: 0,
      manualDispatches: 0,
      mailboxes: TOWN_MAILBOX_DEFS.map((mb) => ({
        id: mb.id,
        name: mb.name,
        col: mb.col,
        row: mb.row,
        heat: 0,
        lockedCycles: 0,
      })),
      lastMailboxId: null,
      suspicion: 0,
      houseHeat: 0,
      houseVisitStreak: 0,
      houseLastVisitCycle: 0,
      officers: [createPoliceOfficerFromTemplate(POLICE_PATROL_ROUTES[0])],
      restaurantInaugurated: false,
    },
    interior: {
      kind: 'player_house',
      nodeId: null,
      returnView: 'town',
      playerX: 2.5,
      playerY: 3.8,
      facing: 'up',
      walkPhase: 0,
      isMoving: false,
    },
  };
}

export function isAltVisionActive(state: GameState): boolean {
  return state.altHeld || state.altLocked;
}
